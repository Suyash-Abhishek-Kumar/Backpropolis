import { chain } from './graph/build'
import type { Graph, Init } from './graph/types'
import type { Session } from './engine/session'
import type { Hidden } from './hidden'

export type Preset = {
  id: string
  title: string
  /** What the network has to learn. */
  task: string
  /** Few enough examples to label each one with its guess. */
  labelled?: boolean
  rate: { min: number; max: number; step: number }
  /** The random start shown first. About 1 in 10 starts get stuck, so pick one that doesn't. */
  firstSeed: number
  /** The hidden layers that suit this problem. */
  hidden: Hidden[]
  graph: (seed: number, hidden?: readonly Hidden[]) => Graph
}

const tanh = (...units: number[]): Hidden[] => units.map((n) => ({ units: n, bend: 'tanh' }))

/** The hidden layers, then one neuron for the guess. */
function layers(hidden: readonly Hidden[], init?: Init) {
  return [
    ...hidden.flatMap(({ units, bend }) => [
      { type: 'dense', units, init: init ?? (bend === 'relu' ? 'he' : 'xavier') } as const,
      ...(bend === 'none' ? [] : [{ type: 'activation', kind: bend } as const]),
    ]),
    { type: 'dense', units: 1, init: init ?? 'xavier' } as const,
  ]
}

const XOR = tanh(3), CIRCLES = tanh(5), MOONS = tanh(6), SPIRALS = tanh(8, 8)
const adamRate = { min: 0.005, max: 0.3, step: 0.005 }

export const PRESETS: Preset[] = [
  {
    id: 'xor',
    title: 'XOR (4 points)',
    task: 'Say 1 when the two inputs differ, 0 when they match',
    labelled: true,
    rate: { min: 0.05, max: 2, step: 0.05 },
    firstSeed: 1,
    // Above a rate of about 0.4, learning from one example at a time gets so
    // jumpy that many starts collapse to zero and never recover.
    hidden: XOR,
    graph: (seed, hidden = XOR) =>
      chain({
        seed,
        dataset: { name: 'xor-corners', batchSize: 1, normalize: false },
        layers: layers(hidden, 'random'),
        loss: 'binary-cross-entropy',
        optimizer: { kind: 'sgd', learningRate: 0.2 },
      }),
  },
  {
    id: 'circles',
    title: 'Circles',
    task: 'Tell the inner disc (1) from the ring around it (0)',
    rate: adamRate,
    firstSeed: 1,
    hidden: CIRCLES,
    graph: (seed, hidden = CIRCLES) =>
      chain({
        seed, dataset: { name: 'circles', noise: 0.03, samples: 200 },
        layers: layers(hidden),
        loss: 'binary-cross-entropy', optimizer: { learningRate: 0.03 },
      }),
  },
  {
    id: 'moons',
    title: 'Moons',
    task: 'Separate two interleaved half moons',
    rate: adamRate,
    firstSeed: 1,
    hidden: MOONS,
    graph: (seed, hidden = MOONS) =>
      chain({
        seed, dataset: { name: 'moons', noise: 0.08, samples: 200 },
        layers: layers(hidden),
        loss: 'binary-cross-entropy', optimizer: { learningRate: 0.03 },
      }),
  },
  {
    id: 'spirals',
    title: 'Spirals',
    task: 'Untangle two spirals. Hard enough to need two hidden layers',
    rate: adamRate,
    firstSeed: 2,
    hidden: SPIRALS,
    graph: (seed, hidden = SPIRALS) =>
      chain({
        seed, dataset: { name: 'spirals', noise: 0.01, samples: 300 },
        layers: layers(hidden),
        loss: 'binary-cross-entropy', optimizer: { learningRate: 0.03 },
      }),
  },
]

const CORNERS = Float64Array.of(0, 0, 0, 1, 1, 0, 1, 1)

export function isSolved(session: Session): boolean {
  const { train, validation } = session.measured
  if (validation) return Math.min(train.accuracy!, validation.accuracy!) >= 0.97
  // Nothing is held back for XOR, so ask for four clearly right answers.
  return session.predict(CORNERS).every((guess, i) => Math.abs(guess - [0, 1, 1, 0][i]) < 0.1)
}
