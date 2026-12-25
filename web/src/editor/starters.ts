import { chain } from '../graph/build'
import { emptyGraph } from '../graph/edit'
import type { Graph } from '../graph/types'

export type Starter = { id: string; title: string; about: string; graph: () => Graph }

/** Places a straight network: layers along the top, data, loss and optimizer below. */
export function layOut(graph: Graph): Graph {
  const GAP = 230
  let column = 0
  const blocks = graph.blocks.map((b) => {
    const low = b.type === 'dataset' || b.type === 'loss' || b.type === 'optimizer'
    const x = b.type === 'dataset' ? 0 : ++column * GAP
    return { ...b, position: { x, y: low ? 170 : 0 } }
  })
  return { ...graph, blocks }
}

const relu = { type: 'activation', kind: 'relu' } as const
const dense = (units: number) => ({ type: 'dense', units }) as const

/**
 * XOR the way it is often done on paper: weights chosen by hand, step
 * activations. Hidden neuron 1 is OR, neuron 2 is NAND, and the output is AND.
 */
function xorByHand(): Graph {
  const step = { type: 'activation', kind: 'step' } as const
  const g = layOut(chain({
    dataset: { name: 'xor-corners', batchSize: 4, normalize: false },
    layers: [
      { type: 'dense', units: 2, init: 'manual', manual: { weights: [[1, 1], [-1, -1]], bias: [-0.5, 1.5] } },
      step,
      { type: 'dense', units: 1, init: 'manual', manual: { weights: [[1, 1]], bias: [-1.5] } },
      step,
    ],
    loss: 'mse',
    optimizer: { kind: 'sgd', learningRate: 0.1 },
  }))
  return {
    ...g,
    blocks: [...g.blocks, { id: 'probe-1', type: 'probe', settings: {}, position: { x: 460, y: -150 } }],
    wires: [...g.wires, { from: { block: 'activation-2', pin: 'y' }, to: { block: 'probe-1', pin: 'x' } }],
  }
}

export const STARTERS: Starter[] = [
  {
    id: 'moons',
    title: 'Moons',
    about: 'Two classes, one small hidden layer',
    graph: () => layOut(chain({
      dataset: { name: 'moons', samples: 300, noise: 0.1 },
      layers: [dense(8), relu, dense(1)],
      loss: 'binary-cross-entropy',
      optimizer: { kind: 'adam', learningRate: 0.02 },
    })),
  },
  {
    id: 'blobs',
    title: 'Three blobs',
    about: 'Three classes, one score for each',
    graph: () => layOut(chain({
      dataset: { name: 'blobs', samples: 300, noise: 0.2 },
      layers: [dense(8), relu, dense(3)],
      loss: 'cross-entropy',
      optimizer: { kind: 'adam', learningRate: 0.02 },
    })),
  },
  {
    id: 'curve',
    title: 'Noisy curve',
    about: 'Predict a number instead of a class',
    graph: () => layOut(chain({
      dataset: { name: 'curve', samples: 200, noise: 0.1 },
      layers: [dense(16), { type: 'activation', kind: 'tanh' }, dense(1)],
      loss: 'mse',
      optimizer: { kind: 'adam', learningRate: 0.02 },
    })),
  },
  {
    id: 'mnist',
    title: 'Handwritten digits',
    about: '5,000 small pictures from MNIST',
    graph: () => layOut(chain({
      dataset: { name: 'mnist', samples: 5000, batchSize: 32 },
      layers: [dense(64), relu, dense(10)],
      loss: 'cross-entropy',
      optimizer: { kind: 'adam', learningRate: 0.002 },
    })),
  },
  { id: 'xor-by-hand', title: 'XOR by hand', about: 'Weights typed in, as on paper', graph: xorByHand },
  { id: 'empty', title: 'Empty canvas', about: 'Only the blocks you add', graph: () => emptyGraph() },
]

export const DEFAULT_STARTER = STARTERS[0]
