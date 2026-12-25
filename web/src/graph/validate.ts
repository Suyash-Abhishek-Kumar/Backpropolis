import { BLOCKS, DATASETS } from './blocks'
import type { Block, BlockOf, BlockType, Graph, Wire, WireShape } from './types'

export type Problem = {
  /** Errors stop training. Warnings don't: a bad idea that runs is a lesson. */
  level: 'error' | 'warning'
  message: string
  block?: string
  wire?: Wire
}

export type Validation = {
  ok: boolean
  problems: Problem[]
  /** Blocks in an order where everything comes after what it needs. */
  order: Block[]
  /** The shape on each output pin, keyed by `pinKey`. */
  shapes: Map<string, WireShape>
}

export const pinKey = (block: string, pin: string) => `${block}.${pin}`

const VERY_LARGE = 300_000

export function validate(graph: Graph): Validation {
  const problems: Problem[] = []
  const error = (message: string, where: Partial<Problem> = {}) => problems.push({ level: 'error', message, ...where })
  const warn = (message: string, where: Partial<Problem> = {}) => problems.push({ level: 'warning', message, ...where })

  const blocks = new Map(graph.blocks.map((b) => [b.id, b]))
  if (blocks.size !== graph.blocks.length) error('Two blocks have the same id.')
  const name = (b: Block) => BLOCKS[b.type].title

  // Wires: do they connect real pins that carry the same kind of thing?
  const incoming = new Map<string, Wire>()
  for (const wire of graph.wires) {
    const from = blocks.get(wire.from.block)
    const to = blocks.get(wire.to.block)
    const out = from && own(BLOCKS[from.type].outputs, wire.from.pin)
    const into = to && own(BLOCKS[to.type].inputs, wire.to.pin)
    if (!from || !to || !out || !into) {
      error('This wire is not connected to a block at both ends.', { wire })
      continue
    }
    if (into !== 'any' && into !== out) {
      error(`${name(from)}'s "${wire.from.pin}" carries ${KIND[out]}, but ${name(to)}'s "${wire.to.pin}" needs ${KIND[into]}.`, { wire })
      continue
    }
    const key = pinKey(wire.to.block, wire.to.pin)
    if (incoming.has(key)) {
      error(`${name(to)}'s "${wire.to.pin}" already has a wire. Each input takes only one.`, { wire })
      continue
    }
    incoming.set(key, wire)
  }

  for (const b of graph.blocks) {
    for (const pin of Object.keys(BLOCKS[b.type].inputs)) {
      if (!graph.wires.some((w) => w.to.block === b.id && w.to.pin === pin)) {
        error(`${name(b)} needs something connected to "${pin}".`, { block: b.id })
      }
    }
    for (const message of settingProblems(b)) error(message, { block: b.id })
  }

  const count = (type: BlockType) => graph.blocks.filter((b) => b.type === type)
  for (const type of ['dataset', 'loss', 'optimizer'] as const) {
    const found = count(type)
    if (found.length === 0) error(`The network needs ${type === 'optimizer' ? 'an' : 'a'} ${BLOCKS[type].title} block to train.`)
    for (const extra of found.slice(1)) error(`Only one ${BLOCKS[type].title} block is supported.`, { block: extra.id })
  }

  // Order: take blocks whose inputs are all done until none are left.
  const order: Block[] = []
  const done = new Set<string>()
  const waiting = [...graph.blocks]
  while (waiting.length) {
    const i = waiting.findIndex((b) =>
      Object.keys(BLOCKS[b.type].inputs).every((pin) => {
        const w = incoming.get(pinKey(b.id, pin))
        return !w || done.has(w.from.block)
      }),
    )
    if (i < 0) {
      error('These blocks are wired in a loop. Values have to flow one way, from the data to the loss.', { block: waiting[0].id })
      break
    }
    const [b] = waiting.splice(i, 1)
    done.add(b.id)
    order.push(b)
  }

  // Shapes, following the order.
  const shapes = new Map<string, WireShape>()
  let parameters = 0
  for (const b of order) {
    const input = (pin: string) => {
      const w = incoming.get(pinKey(b.id, pin))
      return w && shapes.get(pinKey(w.from.block, w.from.pin))
    }
    if (b.type === 'dataset') {
      const d = DATASETS[b.settings.name]
      if (!d) continue
      shapes.set(pinKey(b.id, 'x'), { kind: 'values', size: d.inputs })
      shapes.set(pinKey(b.id, 'target'), { kind: 'target', task: d.task, size: d.size })
    } else if (b.type === 'loss') {
      const prediction = input('prediction')
      const target = input('target')
      if (prediction?.kind === 'values' && target?.kind === 'target') {
        const message = lossProblem(b, prediction.size, target)
        if (message) error(message, { block: b.id, wire: incoming.get(pinKey(b.id, 'prediction')) })
      }
      shapes.set(pinKey(b.id, 'loss'), { kind: 'loss' })
    } else if (b.type !== 'optimizer' && b.type !== 'probe') {
      const x = input('x')
      if (x?.kind !== 'values') continue
      const size = b.type === 'dense' ? b.settings.units : x.size
      if (b.type === 'dense') {
        parameters += (x.size + (b.settings.bias ? 1 : 0)) * size
        const message = manualProblem(b, x.size)
        if (message) error(message, { block: b.id })
      }
      shapes.set(pinKey(b.id, 'y'), { kind: 'values', size })
    }
  }
  if (parameters > VERY_LARGE) {
    warn(`This network has ${parameters.toLocaleString('en')} parameters, which will be slow in the browser.`)
  }

  // Wirings that run but learn badly.
  const sourceOf = (block: string, pin: string) => {
    const w = incoming.get(pinKey(block, pin))
    return w && blocks.get(w.from.block)
  }
  const loss = count('loss')[0] as BlockOf<'loss'> | undefined
  if (loss) {
    const before = sourceOf(loss.id, 'prediction')
    if (loss.settings.kind === 'cross-entropy' && before?.type === 'softmax') {
      warn('Cross-entropy already applies softmax. Doing it twice still runs, but usually learns poorly.', { block: loss.id })
    }
    if (loss.settings.kind !== 'mse' && before?.type === 'activation' && before.settings.kind === 'relu') {
      warn("ReLU right before the loss can't say \"no\": it never goes below 0. Once it gives 0 for every example, no gradient gets back and training stops for good. Remove it: the loss turns scores into probabilities itself.", { block: before.id })
    }
    if (loss.settings.kind === 'binary-cross-entropy' && before?.type === 'activation' && before.settings.kind === 'sigmoid') {
      warn('Binary cross-entropy already applies sigmoid. Doing it twice still runs, but usually learns poorly.', { block: loss.id })
    }
    const trained = new Set<string>()
    for (let b = before; b && !trained.has(b.id); b = sourceOf(b.id, 'x')) trained.add(b.id)
    // All-zero starts make every neuron of a hidden layer identical, forever, unless the next layer pulls on each
    // one differently. Even then, ReLU gives 0 for everything and passes nothing back.
    const later = (id: string) => {
      const between = [...trained].slice(0, [...trained].indexOf(id)).reverse().map((b) => blocks.get(b)!)
      const next = between.findIndex((b) => b.type === 'dense')
      // The last Dense: its neurons answer for different things, so they don't stay identical.
      if (next < 0) return { zeros: false, relu: false }
      return {
        zeros: (between[next] as BlockOf<'dense'>).settings.init === 'zeros',
        relu: between.slice(0, next).some((b) => b.type === 'activation' && b.settings.kind === 'relu'),
      }
    }
    for (const b of count('dense') as BlockOf<'dense'>[]) {
      if (b.settings.init === 'zeros' && b.settings.units > 1 && b.id !== before?.id && trained.has(b.id)) {
        const { zeros, relu } = later(b.id)
        if (zeros) warn(`All ${b.settings.units} neurons start with the same weights, so they get the same gradients and stay identical: it works like a single neuron. Pick random starting weights to break the tie.`, { block: b.id })
        else if (relu) warn('With all weights at zero, the ReLU after this gives 0 for every example and passes no gradient back, so this block never learns. Pick random starting weights.', { block: b.id })
      }
    }
    for (const b of trained) {
      const block = blocks.get(b)!
      if (block.type === 'activation' && block.settings.kind === 'step') {
        warn("Step is flat on both sides of its jump, so no gradient gets back through it: the Dense blocks before it won't learn. That's fine for weights set by hand.", { block: b })
      }
    }
    const dense = count('dense')
    for (const b of dense) {
      if (!trained.has(b.id)) warn("This Dense block doesn't lead to the loss, so it won't learn.", { block: b.id })
    }
    if (!dense.some((b) => trained.has(b.id))) error('There is nothing to train: no Dense block leads to the loss.', { block: loss.id })
  }

  return { ok: !problems.some((p) => p.level === 'error'), problems, order, shapes }
}

export const KIND = { values: 'values', target: 'the right answers', loss: 'the loss' }

/** Look up a pin without matching built-in names such as "constructor". */
export const own = <V>(pins: Record<string, V>, pin: string) => (Object.hasOwn(pins, pin) ? pins[pin] : undefined)

function lossProblem(b: BlockOf<'loss'>, size: number, target: Extract<WireShape, { kind: 'target' }>): string | null {
  const outputs = (n: number) => `${n} value${n === 1 ? '' : 's'}`
  switch (b.settings.kind) {
    case 'mse':
      if (target.task === 'classes') return 'Mean squared error compares numbers, but this data has classes. Use cross-entropy.'
      return size === target.size ? null : `The prediction has ${outputs(size)}, but the answer has ${target.size}. Set the last Dense block to ${target.size}.`
    case 'binary-cross-entropy':
      if (target.task !== 'binary') return 'Binary cross-entropy is for data with exactly two classes.'
      return size === 1 ? null : `Binary cross-entropy needs 1 value, but the prediction has ${size}. Set the last Dense block to 1.`
    case 'cross-entropy': {
      if (target.task === 'number') return 'Cross-entropy is for choosing a class, but this data has numbers. Use mean squared error.'
      const classes = target.task === 'binary' ? 2 : target.size
      return size === classes ? null : `There are ${classes} classes, so the prediction needs ${classes} values, one score each. It has ${size}.`
    }
  }
}

/** Hand-set weights must fit the block: one row per unit, one number per input. */
function manualProblem(b: BlockOf<'dense'>, inputs: number): string | null {
  const s = b.settings
  if (s.init !== 'manual') return null
  const m = s.manual
  const fits = !!m && Array.isArray(m.weights) && m.weights.length === s.units &&
    m.weights.every((row) => Array.isArray(row) && row.length === inputs && row.every(Number.isFinite)) &&
    (!s.bias || (Array.isArray(m.bias) && m.bias.length === s.units && m.bias.every(Number.isFinite)))
  if (fits) return null
  return `The hand-set weights don't fit: this block needs ${s.units} row${s.units === 1 ? '' : 's'} of ${inputs} weight${inputs === 1 ? '' : 's'}${s.bias ? ' and a bias for each unit' : ''}, all numbers.`
}

export function settingProblems(b: Block): string[] {
  const out: string[] = []
  const whole = (v: number, min: number) => Number.isInteger(v) && v >= min
  switch (b.type) {
    case 'dataset': {
      const s = b.settings
      if (!Object.hasOwn(DATASETS, s.name)) out.push('This dataset does not exist.')
      if (!whole(s.samples, 4)) out.push('Samples must be a whole number, 4 or more.')
      if (s.name === 'mnist' && s.samples > 5000) out.push('This copy of MNIST has 5000 examples for training and validation.')
      if (!whole(s.batchSize, 1)) out.push('Batch size must be a whole number, 1 or more.')
      if (!(s.noise >= 0)) out.push('Noise cannot be negative.')
      if (!(s.validation >= 0 && s.test >= 0 && s.validation + s.test <= 0.9)) {
        out.push('Keep at least 10% of the data for training.')
      }
      break
    }
    case 'dense':
      if (!whole(b.settings.units, 1)) out.push('Units must be a whole number, 1 or more.')
      break
    case 'dropout':
      if (!(b.settings.rate >= 0 && b.settings.rate < 1)) out.push('Dropout rate must be at least 0 and less than 1.')
      break
    case 'optimizer':
      out.push(...optimizerProblems(b.settings))
      break
  }
  return out
}

export function optimizerProblems(s: BlockOf<'optimizer'>['settings']): string[] {
  const out: string[] = []
  if (!(s.learningRate > 0 && Number.isFinite(s.learningRate))) out.push('Learning rate must be above 0.')
  if (!(s.momentum >= 0 && s.momentum < 1)) out.push('Momentum must be at least 0 and less than 1.')
  if (!(s.weightDecay >= 0 && Number.isFinite(s.weightDecay))) out.push('Weight decay cannot be negative.')
  return out
}
