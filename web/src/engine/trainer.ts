// Training as the worker runs it, kept free of worker code so it can be tested.
import { DATASETS } from '../graph/blocks'
import type { BlockOf, Graph, Task } from '../graph/types'
import type { Mnist } from './datasets'
import { strongest } from '../format'
import { wireId } from '../graph/edit'
import {
  WIRE_VALUES, type Histogram, type Info, type LayerGradient, type Peek, type Picture, type Reading, type Speed, type Status, type TestResult,
  type View, type WireReading,
} from './protocol'
import { Session, type LiveSettings } from './session'

const GRID = 48
const CURVE_STEPS = 120

/** How long one burst of training may take, and how many steps it may do. */
export const SPEEDS: Record<Speed, { every: number; steps: number; budget: number }> = {
  slow: { every: 200, steps: 1, budget: 200 },
  normal: { every: 16, steps: 1, budget: 16 },
  fast: { every: 0, steps: Infinity, budget: 40 },
}

export class Trainer {
  readonly session: Session
  readonly info: Info
  private readonly task: Task
  private readonly inputs: Float64Array | null
  /** How many measurements the page already has. */
  private known = 0

  constructor(graph: Graph, mnist?: Mnist) {
    this.session = new Session(graph, { mnist })
    const dataset = graph.blocks.find((b) => b.type === 'dataset') as BlockOf<'dataset'>
    this.task = DATASETS[dataset.settings.name].task
    const { picture, inputs } = makePicture(this.session, this.task)
    this.inputs = inputs
    const { data, network } = this.session
    this.info = {
      parameters: network.parameterCount,
      train: data.train.count,
      validation: data.validation.count,
      task: this.task,
      picture,
    }
  }

  /** Trains for up to `steps` steps or `budget` milliseconds. Returns false once it can't go on. */
  run(steps: number, budget: number): boolean {
    const end = performance.now() + budget
    for (let i = 0; i < steps; i++) {
      if (!this.session.nextStep()) return false
      if (performance.now() >= end) break
    }
    return !this.session.diverged
  }

  goTo(step: number) {
    this.session.goTo(step)
  }

  change(settings: LiveSettings) {
    this.session.change(settings)
    // Changing a setting drops the measurements recorded after this step.
    this.known = Math.min(this.known, this.session.measurements.length)
  }

  /** The block the page is looking inside. */
  inspecting: string | null = null

  status(playing: boolean, withView: boolean): Status {
    const s = this.session
    const from = Math.min(this.known, s.measurements.length)
    this.known = s.measurements.length
    return {
      step: s.step,
      reached: s.reached,
      playing,
      diverged: s.diverged,
      settings: s.settings,
      measurementsFrom: from,
      measurements: s.measurements.slice(from),
      view: withView ? this.view() : null,
      probes: withView ? this.probes() : null,
      wires: withView ? readWires(this.session) : null,
      layers: withView ? layerGradients(this.session) : null,
      awake: withView ? neuronsAwake(this.session) : null,
      peek: withView && this.inspecting ? this.peek(this.inspecting) : null,
    }
  }

  peek(id: string): Peek | null {
    return inspect(this.session, id)
  }

  probes(): Record<string, Reading> {
    return readProbes(this.session)
  }

  /** The network's guesses across the picture, or null if there is no picture. */
  view(): View | null {
    if (!this.inputs) return null
    const out = this.session.predict(this.inputs)
    const size = this.session.network.predictionSize
    if (size === 1) return { classes: 1, values: Float32Array.from(out) }
    // With two classes, how sure it is of class 1 says everything.
    if (this.task === 'binary' && size === 2) {
      return { classes: 1, values: Float32Array.from({ length: out.length / 2 }, (_, i) => out[i * 2 + 1]) }
    }
    return { classes: size, values: Float32Array.from(out) }
  }
}

const SHOWN = 64
const MATRIX = 1024

/** The first `count` numbers of the first example. */
function firstRow(values: Float64Array, size: number) {
  return { values: Array.from(values.subarray(0, Math.min(size, SHOWN))), size }
}

function histogram(values: ArrayLike<number>, bins = 24): Histogram {
  let low = Infinity, high = -Infinity
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) continue
    low = Math.min(low, values[i])
    high = Math.max(high, values[i])
  }
  if (!(low <= high)) return { low: 0, high: 0, counts: [] }
  if (low === high) { low -= 0.5; high += 0.5 }
  const counts = new Array<number>(bins).fill(0)
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) continue
    counts[Math.min(bins - 1, Math.floor(((values[i] - low) / (high - low)) * bins))]++
  }
  return { low, high, counts }
}

const rows = (flat: Float64Array, units: number, inputs: number) =>
  Array.from({ length: units }, (_, u) => Array.from(flat.subarray(u * inputs, (u + 1) * inputs)))

export function inspect(session: Session, id: string): Peek | null {
  const { graph, network, data } = session
  const block = graph.blocks.find((b) => b.id === id)
  if (!block) return null
  const detail = session.detail
  const source = (pin: string) => graph.wires.find((w) => w.to.block === id && w.to.pin === pin)?.from
  const valuesOf = (from: string) => {
    const out = detail.outputs.get(from)
    return out ? firstRow(out, out.length / detail.batch.count) : null
  }
  const blameOf = (from: string) => {
    const g = detail.blame.get(from)
    if (!g) return null
    const size = g.length / detail.batch.count
    return Array.from(g.subarray(0, Math.min(size, SHOWN)))
  }
  const peek: Peek = { block: id, step: session.step, input: null, output: null, blame: null, inputBlame: null }
  const from = source('x')

  switch (block.type) {
    case 'dataset': {
      const x = detail.batch.x.subarray(0, data.mean.length)
      peek.output = firstRow(detail.batch.x, data.mean.length)
      peek.dataset = {
        raw: Array.from(x.subarray(0, SHOWN), (v, k) => v * data.spread[k] + data.mean[k]),
        target: detail.batch.y[0],
        batch: detail.batch.count,
      }
      break
    }
    case 'loss': {
      const prediction = detail.outputs.get(network.prediction)!
      peek.loss = {
        value: detail.loss,
        prediction: Array.from(network.readable(prediction.subarray(0, network.predictionSize))),
        target: detail.batch.y[0],
      }
      peek.input = valuesOf(network.prediction)
      break
    }
    case 'optimizer': {
      let sum = 0
      for (const g of detail.gradients) sum += g * g
      peek.optimizer = { gradientSize: Math.sqrt(sum), learningRate: session.settings.learningRate }
      break
    }
    case 'probe': {
      const wire = source('x')
      if (wire) peek.input = valuesOf(wire.block)
      break
    }
    default: {
      if (from) peek.input = valuesOf(from.block)
      peek.output = valuesOf(id)
      peek.blame = blameOf(id)
      if (from && peek.blame) peek.inputBlame = blameOf(from.block)
      const layout = network.dense.find((d) => d.block === id)
      if (layout) {
        const { inputs, units, weights: at, bias: biasAt, trained } = layout
        const p = session.before
        const w = p.subarray(at, at + inputs * units)
        const g = detail.gradients.subarray(at, at + inputs * units)
        const small = inputs * units <= MATRIX
        peek.dense = {
          inputs, units,
          weights: small ? rows(w, units, inputs) : null,
          bias: biasAt === null ? null : Array.from(p.subarray(biasAt, biasAt + units)),
          gradients: small ? rows(g, units, inputs) : null,
          biasGradients: biasAt === null ? null : Array.from(detail.gradients.subarray(biasAt, biasAt + units)),
          weightSpread: histogram(w),
          gradientSpread: histogram(g),
          learns: trained,
        }
      }
    }
  }
  return peek
}

const MISTAKES = 8

/** Null when there is nothing to test on, or no right and wrong. */
export function finalTest(session: Session): TestResult | null {
  const { network, current, data: { test, mean, spread } } = session
  const accuracy = session.evaluate('test')?.accuracy
  if (accuracy == null) return null
  const mistakes: TestResult['mistakes'] = []
  if (test.inputs === 784) {
    const out = network.forward(current, test.x, test.count).outputs.get(network.prediction)!
    const size = network.predictionSize
    for (let i = 0; i < test.count && mistakes.length < MISTAKES; i++) {
      const scores = out.subarray(i * size, (i + 1) * size)
      const guess = scores.indexOf(Math.max(...scores))
      if (guess === test.y[i]) continue
      const pixels = Array.from(test.x.subarray(i * 784, (i + 1) * 784), (v, k) => v * spread[k] + mean[k])
      mistakes.push({ pixels, guess, answer: test.y[i] })
    }
  }
  return { step: session.step, accuracy, mistakes }
}

export function layerGradients({ network, detail }: Session): LayerGradient[] {
  return network.dense.map(({ block, weights, inputs, units }) => {
    let sum = 0
    for (let i = weights; i < weights + inputs * units; i++) sum += Math.abs(detail.gradients[i])
    return { block, size: sum / (inputs * units) }
  })
}

const QUICK = 2000

/** For each neuron of the first Activation block, the share of training examples it gives anything but 0 for. */
export function neuronsAwake({ graph, network, current, data: { train } }: Session): number[] | null {
  if (network.parameterCount > QUICK) return null
  const outputs = network.forward(current, train.x, train.count).outputs
  const out = graph.blocks.flatMap((b) => (b.type === 'activation' && outputs.get(b.id)) || [])[0]
  if (!out) return null
  const units = out.length / train.count
  return Array.from({ length: units }, (_, u) => {
    let awake = 0
    for (let i = u; i < out.length; i += units) if (out[i] !== 0) awake++
    return awake / train.count
  })
}

/** What every Probe block sees, for the first example of this step. */
export function readProbes(session: Session): Record<string, Reading> {
  const { graph } = session
  const out: Record<string, Reading> = {}
  const probes = graph.blocks.filter((b) => b.type === 'probe')
  if (!probes.length) return out
  const detail = session.detail
  for (const probe of probes) {
    const wire = graph.wires.find((w) => w.to.block === probe.id)
    if (!wire) continue
    const from = graph.blocks.find((b) => b.id === wire.from.block)
    if (from?.type === 'loss') out[probe.id] = { kind: 'loss', value: detail.loss }
    else if (from?.type === 'dataset' && wire.from.pin === 'target') out[probe.id] = { kind: 'target', value: detail.batch.y[0] }
    else {
      const values = detail.outputs.get(wire.from.block)
      if (values) out[probe.id] = { kind: 'values', ...firstRow(values, values.length / detail.batch.count) }
    }
  }
  return out
}

/** What every wire carries, for the first example of this step, and the gradient coming back along it. */
export function readWires(session: Session): Record<string, WireReading> {
  const { graph, detail } = session
  const count = detail.batch.count
  const firstOf = (all: Float64Array) => strongest(all.subarray(0, all.length / count), WIRE_VALUES)
  // The one path that training follows: from the loss back to the first block after the data.
  const path = new Set<string>()
  for (let wire = graph.wires.find((w) => w.to.pin === 'prediction'); wire; ) {
    path.add(wireId(wire))
    const before: string = wire.from.block
    wire = graph.wires.find((w) => w.to.block === before && w.to.pin === 'x')
  }
  const out: Record<string, WireReading> = {}
  for (const wire of graph.wires) {
    const from = graph.blocks.find((b) => b.id === wire.from.block)
    let forward: Reading
    let back: number[] | null = null
    if (from?.type === 'loss') forward = { kind: 'loss', value: detail.loss }
    else if (wire.from.pin === 'target') forward = { kind: 'target', value: detail.batch.y[0] }
    else {
      const values = detail.outputs.get(wire.from.block)
      if (!values) continue
      forward = { kind: 'values', values: firstOf(values), size: values.length / count }
      // Nothing in the data can learn, so the gradient has no use for its wires.
      const blame = detail.blame.get(wire.from.block)
      if (blame && from?.type !== 'dataset' && path.has(wireId(wire))) back = firstOf(blame)
    }
    out[wireId(wire)] = { forward, back }
  }
  return out
}

/** Decides what to draw, and the inputs to ask the network about. */
export function makePicture(session: Session, task: Task): { picture: Picture; inputs: Float64Array | null } {
  const { train, mean, spread } = session.data
  const count = Math.min(train.count, 500)
  const raw = (i: number, k: number) => train.x[i * train.inputs + k] * spread[k] + mean[k]

  if (train.inputs === 2 && task !== 'number') {
    const x = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      x[i * 2] = raw(i, 0)
      x[i * 2 + 1] = raw(i, 1)
    }
    const xs = x.filter((_, i) => i % 2 === 0), ys = x.filter((_, i) => i % 2 === 1)
    const range = (v: Float32Array) => [Math.min(...v), Math.max(...v)] as const
    const [x0, x1] = range(xs), [y0, y1] = range(ys)
    const span = Math.max(x1 - x0, y1 - y0, 1e-6) * (count <= 4 ? 1.8 : 1.2)
    const low: [number, number] = [(x0 + x1 - span) / 2, (y0 + y1 - span) / 2]
    const inputs = new Float64Array(GRID * GRID * 2)
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        inputs[(row * GRID + col) * 2] = low[0] + (span * (col + 0.5)) / GRID
        inputs[(row * GRID + col) * 2 + 1] = low[1] + span * (1 - (row + 0.5) / GRID)
      }
    }
    const labels = Float32Array.from(train.y.subarray(0, count))
    return { picture: { kind: 'plane', low, span, grid: GRID, x, labels }, inputs }
  }

  if (train.inputs === 1 && task === 'number') {
    const x = Float32Array.from({ length: count }, (_, i) => raw(i, 0))
    const y = Float32Array.from(train.y.subarray(0, count))
    const low = Math.min(...x), high = Math.max(...x)
    const inputs = Float64Array.from({ length: CURVE_STEPS }, (_, i) => low + ((high - low) * i) / (CURVE_STEPS - 1))
    return { picture: { kind: 'curve', low, high, steps: CURVE_STEPS, x, y }, inputs }
  }

  return { picture: { kind: 'none' }, inputs: null }
}
