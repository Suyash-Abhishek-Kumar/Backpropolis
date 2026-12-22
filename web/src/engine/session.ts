import { DATASETS } from '../graph/blocks'
import type { BlockOf, Graph, OptimizerSettings } from '../graph/types'
import { optimizerProblems } from '../graph/validate'
import { batchIndices, makeData, normalize, take, type Data, type Examples, type Mnist, type Split } from './datasets'
import { Network, type Backward, type Pass } from './network'
import { emptyMemory, update, type Weights } from './optimizer'
import { Snapshots } from './snapshots'

export const PHASES = ['Example', 'Forward', 'Loss', 'Backward', 'Update'] as const
export const UPDATE = PHASES.length - 1

export type Measurement = {
  step: number
  train: { loss: number; accuracy: number | null }
  /** Null when the dataset holds nothing back. */
  validation: { loss: number; accuracy: number | null } | null
}

/** Everything that happened inside one step. */
export type StepDetail = Pass & Backward & { batch: Examples; loss: number }

/** Settings that can change without starting again. */
export type LiveSettings = Partial<Omit<OptimizerSettings, 'kind'>>

const SNAPSHOT_EVERY = 10
const MEASURE_AT_MOST = 500

/**
 * One training run, which can move in both directions.
 *
 * Nothing random is remembered: the batch and dropout of a step depend only on
 * the seed and the step number. So replaying from a snapshot gives exactly the
 * same weights, and that is how rewind works.
 */
export class Session {
  readonly network: Network
  readonly data: Data
  /** Loss and accuracy over time, oldest first. */
  readonly measurements: Measurement[] = []
  /** Batch loss at each step. */
  readonly batchLosses: number[] = []

  private position = { step: 0, phase: 0 }
  private furthest = 0
  private weights: Weights
  private updated: Weights | null = null
  private detailNow: StepDetail | null = null
  private readonly snapshots: Snapshots
  private readonly ranges: [number, number][]
  private readonly changes: { step: number; settings: OptimizerSettings }[]
  private readonly sample: Examples
  private readonly measureEvery: number
  private readonly binary: boolean
  private readonly batchSize: number

  constructor(readonly graph: Graph, options: { mnist?: Mnist; snapshotBudget?: number } = {}) {
    this.network = new Network(graph)
    const dataset = graph.blocks.find((b) => b.type === 'dataset') as BlockOf<'dataset'>
    const optimizer = graph.blocks.find((b) => b.type === 'optimizer') as BlockOf<'optimizer'>
    this.binary = DATASETS[dataset.settings.name].task === 'binary'
    this.batchSize = dataset.settings.batchSize
    this.data = makeData(dataset.settings, graph.seed, options.mnist)
    this.changes = [{ step: 0, settings: { ...optimizer.settings } }]
    this.ranges = this.network.dense
      .filter((d) => d.trained)
      .map((d) => [d.weights, (d.bias ?? d.weights + d.inputs * d.units - d.units) + d.units])

    this.sample = head(this.data.train, MEASURE_AT_MOST)
    // Measuring costs time, so big networks are measured less often.
    const work = (this.sample.count + this.data.validation.count) * this.network.parameterCount
    const stepWork = Math.min(this.batchSize, this.data.train.count) * this.network.parameterCount * 4
    this.measureEvery = work <= 100_000 ? 1 : Math.min(50, Math.ceil(work / stepWork))

    const parameters = this.network.initialParameters()
    this.weights = { parameters, memory: emptyMemory(optimizer.settings.kind, parameters.length) }
    this.snapshots = new Snapshots(options.snapshotBudget ?? 64 * 1024 * 1024)
    this.snapshots.add(0, this.weights)
    this.measure(0, this.weights)
  }

  get step() { return this.position.step }
  get phase() { return this.position.phase }
  /** The latest step reached so far. Rewinding doesn't lower it. */
  get reached() { return this.furthest }
  /** Weights before this step's update. */
  get before(): Float64Array { return this.weights.parameters }
  /** Weights as they are now, including the update if it has happened. */
  get current(): Float64Array { return (this.updated ?? this.weights).parameters }
  /** The optimizer settings this step uses. */
  get settings(): OptimizerSettings { return this.settingsAt(this.step) }
  /** The learning rate the next update will use, for showing on a control. */
  get liveRate(): number { return this.settingsAt(this.phase === UPDATE ? this.step + 1 : this.step).learningRate }
  /** True when the weights have blown up and training can't go on. */
  get diverged(): boolean { return this.updated !== null && !this.updated.parameters.every(Number.isFinite) }

  get detail(): StepDetail {
    return (this.detailNow ??= this.calculate())
  }

  /** Move on one phase. Returns false if training has diverged. */
  nextPhase(): boolean {
    if (this.phase < UPDATE) {
      this.position.phase++
      if (this.phase === UPDATE) this.applyUpdate()
      return true
    }
    if (this.diverged) return false
    this.weights = this.updated!
    this.moveTo(this.step + 1)
    if (this.step % SNAPSHOT_EVERY === 0) this.snapshots.add(this.step, this.weights)
    return true
  }

  /** Finish this step and stop at the start of the next one. */
  nextStep(): boolean {
    const from = this.step
    while (this.step === from) if (!this.nextPhase()) return false
    return true
  }

  previousPhase() {
    if (this.phase > 0) {
      this.position.phase--
      this.updated = null
    } else if (this.step > 0) {
      this.goTo(this.step - 1)
      this.position.phase = UPDATE
      this.applyUpdate()
    }
  }

  /** Jump to the start of any step up to the furthest one reached. */
  goTo(step: number) {
    const target = Math.max(0, Math.min(Math.floor(step), this.furthest))
    const start = this.snapshots.before(target)
    // Carry on from here if that is closer than the snapshot.
    if (!(this.step <= target && this.step >= start.step)) {
      this.weights = start.weights
      this.moveTo(start.step)
    }
    while (this.step < target) {
      this.weights = this.stepped()
      this.moveTo(this.step + 1)
    }
    this.moveTo(target)
  }

  /**
   * Change the optimizer from this step on. Steps already recorded after this
   * point no longer match, so they are dropped.
   */
  change(settings: LiveSettings) {
    // Once this step's update is done, the change starts with the next step.
    const from = this.phase === UPDATE ? this.step + 1 : this.step
    const old = this.settingsAt(from)
    const next = { ...old, ...settings }
    const [problem] = optimizerProblems(next)
    if (problem) throw new Error(problem)
    if (Object.entries(next).every(([k, v]) => old[k as keyof OptimizerSettings] === v)) return
    while (this.changes.length && this.changes.at(-1)!.step >= from) this.changes.pop()
    this.changes.push({ step: from, settings: next })
    this.furthest = Math.min(this.furthest, from)
    this.snapshots.dropAfter(from)
    while (this.measurements.length && this.measurements.at(-1)!.step > from) this.measurements.pop()
    this.batchLosses.length = Math.min(this.batchLosses.length, from)
  }

  /** The newest measurement that isn't in the future. */
  get measured(): Measurement {
    const now = this.phase === UPDATE ? this.step + 1 : this.step
    return this.measurements.findLast((m) => m.step <= now)!
  }

  evaluate(split: Split) {
    return this.network.evaluate(this.current, this.data[split], this.binary)
  }

  /** Predictions for raw inputs, as probabilities or plain numbers. */
  predict(inputs: Float64Array): Float64Array {
    const x = inputs.slice()
    normalize(x, this.data.mean, this.data.spread)
    const pass = this.network.forward(this.current, x, x.length / this.data.mean.length)
    return this.network.readable(pass.outputs.get(this.network.prediction)!)
  }

  private settingsAt(step: number) {
    return this.changes.findLast((c) => c.step <= step)!.settings
  }

  private moveTo(step: number) {
    if (step !== this.position.step) this.detailNow = null
    this.position = { step, phase: 0 }
    this.updated = null
  }

  private calculate(): StepDetail {
    const { network } = this
    const batch = take(this.data.train, batchIndices(this.data.train.count, this.batchSize, this.graph.seed, this.step))
    const pass = network.forward(this.weights.parameters, batch.x, batch.count, this.step)
    const { loss, blame } = network.loss(pass.outputs.get(network.prediction)!, batch.y)
    return { ...pass, ...network.backward(this.weights.parameters, pass, blame), batch, loss }
  }

  private stepped(): Weights {
    return update(this.weights, this.detail.gradients, this.ranges, this.settings, this.step)
  }

  private applyUpdate() {
    this.updated = this.stepped()
    const next = this.step + 1
    if (next <= this.furthest || this.diverged) return
    this.furthest = next
    this.batchLosses[this.step] = this.detail.loss
    if (next % this.measureEvery === 0) this.measure(next, this.updated)
  }

  private measure(step: number, { parameters }: Weights) {
    this.measurements.push({
      step,
      train: this.network.evaluate(parameters, this.sample, this.binary)!,
      validation: this.network.evaluate(parameters, this.data.validation, this.binary),
    })
  }
}

function head(e: Examples, count: number): Examples {
  const n = Math.min(count, e.count)
  return { count: n, inputs: e.inputs, x: e.x.subarray(0, n * e.inputs), y: e.y.subarray(0, n) }
}
