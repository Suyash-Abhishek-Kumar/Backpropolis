import { DATASETS } from '../graph/blocks'
import type { DatasetSettings } from '../graph/types'
import { normal, random, shuffled } from './random'

/** Examples stored flat: `x` holds `inputs` numbers per example, `y` holds one. */
export type Examples = { count: number; inputs: number; x: Float64Array; y: Float64Array }
export type Split = 'train' | 'validation' | 'test'
export type Data = Record<Split, Examples> & {
  /** What was subtracted and divided by, one number per input. */
  mean: Float64Array
  spread: Float64Array
}

/** Raw MNIST bytes: 5000 training examples, then 1000 test examples. */
export type Mnist = { images: Uint8Array; labels: Uint8Array }
const MNIST_TRAIN = 5000
const MNIST_TEST = 1000

export function parseMnist(bytes: Uint8Array): Mnist {
  const n = MNIST_TRAIN + MNIST_TEST
  if (bytes.length !== n * 785) throw new Error('The MNIST file has the wrong size.')
  return { labels: bytes.subarray(0, n), images: bytes.subarray(n) }
}

export async function fetchMnist(url: string): Promise<Mnist> {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`Could not load MNIST (${response.status}).`)
  const unzipped = response.body.pipeThrough(new DecompressionStream('gzip'))
  return parseMnist(new Uint8Array(await new Response(unzipped).arrayBuffer()))
}

type Point = { x: number[]; y: number }
type Maker = (i: number, n: number, uniform: () => number, bell: () => number, noise: number) => Point

const MAKERS: Record<Exclude<DatasetSettings['name'], 'mnist' | 'xor-corners'>, Maker> = {
  xor: (i, _n, uniform, bell, noise) => {
    const a = i & 1
    const b = (i >> 1) & 1
    const side = (bit: number) => (bit ? 1 : -1) * (0.15 + 0.85 * uniform()) + bell() * noise
    return { x: [side(a), side(b)], y: a ^ b }
  },
  // Two clouds that one straight line can separate, but not through (0, 0).
  groups: (i, _n, _uniform, bell, noise) => {
    const one = i & 1
    return { x: [(one ? 1.4 : 0.3) + bell() * noise, (one ? 0.4 : 1.2) + bell() * noise], y: one }
  },
  // Class 1 is the inner disc, class 0 the ring around it.
  circles: (i, _n, uniform, bell, noise) => {
    const inside = i & 1
    const angle = 2 * Math.PI * uniform()
    const radius = inside ? 0.4 * Math.sqrt(uniform()) : 0.75 + 0.25 * uniform()
    return { x: [radius * Math.cos(angle) + bell() * noise, radius * Math.sin(angle) + bell() * noise], y: inside }
  },
  moons: (i, _n, uniform, bell, noise) => {
    const lower = i & 1
    const angle = Math.PI * uniform()
    const x = lower ? 1 - Math.cos(angle) : Math.cos(angle)
    const y = lower ? 0.5 - Math.sin(angle) : Math.sin(angle)
    return { x: [x + bell() * noise, y + bell() * noise], y: lower }
  },
  spirals: (i, n, _uniform, bell, noise) => {
    const arm = i & 1
    const t = (i >> 1) / Math.max(1, (n >> 1) - 1)
    const angle = 1.25 * 2 * Math.PI * t + arm * Math.PI
    const radius = 0.1 + 0.9 * t
    return { x: [radius * Math.cos(angle) + bell() * noise, radius * Math.sin(angle) + bell() * noise], y: arm }
  },
  blobs: (i, _n, _uniform, bell, noise) => {
    const c = i % 3
    const angle = (2 * Math.PI * c) / 3 + Math.PI / 2
    const wide = 0.15 + noise
    return { x: [Math.cos(angle) + bell() * wide, Math.sin(angle) + bell() * wide], y: c }
  },
  curve: (_i, _n, uniform, bell, noise) => {
    const x = uniform() * 2 - 1
    return { x: [x], y: Math.sin(Math.PI * x) + bell() * noise }
  },
}

function pack(points: Point[], inputs: number): Examples {
  const x = new Float64Array(points.length * inputs)
  points.forEach((p, i) => x.set(p.x, i * inputs))
  return { count: points.length, inputs, x, y: Float64Array.from(points, (p) => p.y) }
}

function mnistExamples(mnist: Mnist, start: number, count: number): Examples {
  const x = new Float64Array(count * 784)
  for (let i = 0; i < x.length; i++) x[i] = mnist.images[start * 784 + i] / 255
  return { count, inputs: 784, x, y: Float64Array.from(mnist.labels.subarray(start, start + count)) }
}

export function makeData(s: DatasetSettings, seed: number, mnist?: Mnist): Data {
  const { inputs } = DATASETS[s.name]
  let train: Examples, validation: Examples, test: Examples

  if (s.name === 'xor-corners') {
    // Only four examples exist, so there is nothing to hold back.
    const all = [0, 1, 2, 3].map((i) => ({ x: [i >> 1, i & 1], y: (i >> 1) ^ (i & 1) }))
    train = pack(all, 2)
    validation = test = pack([], 2)
  } else if (s.name === 'mnist') {
    if (!mnist) throw new Error('MNIST has to be loaded first.')
    // MNIST comes with its own test set, so only validation is cut from training.
    const held = Math.round(s.samples * s.validation)
    train = mnistExamples(mnist, 0, s.samples - held)
    validation = mnistExamples(mnist, s.samples - held, held)
    test = mnistExamples(mnist, MNIST_TRAIN, s.test > 0 ? MNIST_TEST : 0)
  } else {
    const uniform = random(seed, 'data')
    const bell = normal(random(seed, 'noise'))
    const make = MAKERS[s.name]
    const points = Array.from({ length: s.samples }, (_, i) => make(i, s.samples, uniform, bell, s.noise))
    const order = shuffled(s.samples, random(seed, 'split'))
    const held = Math.round(s.samples * s.validation)
    const tests = Math.round(s.samples * s.test)
    const cut = (from: number, to: number) => pack([...order.subarray(from, to)].map((i) => points[i]), inputs)
    validation = cut(0, held)
    test = cut(held, held + tests)
    train = cut(held + tests, s.samples)
  }

  const mean = new Float64Array(inputs)
  const spread = new Float64Array(inputs).fill(1)
  if (s.normalize) {
    // Measured on training data only: validation and test must stay unseen.
    // All MNIST pixels share one scale, because many never change at all.
    const groups = s.name === 'mnist' ? 1 : inputs
    for (let g = 0; g < groups; g++) {
      let sum = 0, squares = 0, n = 0
      for (let i = g; i < train.x.length; i += groups) { sum += train.x[i]; n++ }
      const m = sum / n
      for (let i = g; i < train.x.length; i += groups) squares += (train.x[i] - m) ** 2
      const d = Math.sqrt(squares / n) || 1
      for (let k = g; k < inputs; k += groups) { mean[k] = m; spread[k] = d }
    }
    for (const part of new Set([train, validation, test])) normalize(part.x, mean, spread)
  }
  return { train, validation, test, mean, spread }
}

export function normalize(x: Float64Array, mean: Float64Array, spread: Float64Array) {
  const n = mean.length
  for (let i = 0; i < x.length; i++) x[i] = (x[i] - mean[i % n]) / spread[i % n]
}

/** The examples used in one step. Every epoch sees each example once, reshuffled. */
export function batchIndices(count: number, batchSize: number, seed: number, step: number): Int32Array {
  const perEpoch = Math.ceil(count / batchSize)
  const epoch = Math.floor(step / perEpoch)
  const start = (step % perEpoch) * batchSize
  return epochOrder(count, seed, epoch).subarray(start, start + batchSize)
}

// Shuffling a big set for every step would be slow, so remember the last one.
let last: { key: string; order: Int32Array } = { key: '', order: new Int32Array() }
function epochOrder(count: number, seed: number, epoch: number): Int32Array {
  const key = `${count} ${seed} ${epoch}`
  if (last.key !== key) last = { key, order: shuffled(count, random(seed, 'shuffle', epoch)) }
  return last.order
}

export function take(from: Examples, indices: Int32Array): Examples {
  const x = new Float64Array(indices.length * from.inputs)
  const y = new Float64Array(indices.length)
  indices.forEach((source, i) => {
    x.set(from.x.subarray(source * from.inputs, (source + 1) * from.inputs), i * from.inputs)
    y[i] = from.y[source]
  })
  return { count: indices.length, inputs: from.inputs, x, y }
}
