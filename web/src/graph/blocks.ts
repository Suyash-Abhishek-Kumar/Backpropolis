import type { BlockType, DatasetName, Settings, Task, WireShape } from './types'

type PinKind = WireShape['kind'] | 'any'

type Definition<T extends BlockType> = {
  title: string
  /** One or two sentences a student reads in the editor. */
  help: string
  inputs: Record<string, PinKind>
  outputs: Record<string, WireShape['kind']>
  defaults: Settings[T]
}

export const BLOCKS: { [T in BlockType]: Definition<T> } = {
  dataset: {
    title: 'Dataset',
    help: 'Hands out examples in small groups called batches: the inputs, and the right answers.',
    inputs: {},
    outputs: { x: 'values', target: 'target' },
    defaults: {
      name: 'moons', samples: 300, noise: 0.1, validation: 0.2, test: 0.2, batchSize: 10, normalize: true,
    },
  },
  dense: {
    title: 'Dense',
    help: 'A layer of neurons. Every neuron sees every input, with its own weight for each one.',
    inputs: { x: 'values' },
    outputs: { y: 'values' },
    defaults: { units: 8, bias: true, init: 'xavier', manual: null },
  },
  activation: {
    title: 'Activation',
    help: 'Bends each value. Without this, stacked Dense layers can only draw straight lines.',
    inputs: { x: 'values' },
    outputs: { y: 'values' },
    defaults: { kind: 'relu' },
  },
  dropout: {
    title: 'Dropout',
    help: 'Randomly silences some values during training, so the network cannot lean on any single one.',
    inputs: { x: 'values' },
    outputs: { y: 'values' },
    defaults: { rate: 0.2 },
  },
  softmax: {
    title: 'Softmax',
    help: 'Turns a list of scores into probabilities that add up to 1.',
    inputs: { x: 'values' },
    outputs: { y: 'values' },
    defaults: {},
  },
  loss: {
    title: 'Loss',
    help: 'Measures how wrong the prediction is, as one number. Training tries to make it smaller.',
    inputs: { prediction: 'values', target: 'target' },
    outputs: { loss: 'loss' },
    defaults: { kind: 'binary-cross-entropy' },
  },
  optimizer: {
    title: 'Optimizer',
    help: 'Nudges every weight that feeds the loss, in the direction that lowers it.',
    inputs: { loss: 'loss' },
    outputs: {},
    defaults: { kind: 'adam', learningRate: 0.01, momentum: 0.9, weightDecay: 0 },
  },
  probe: {
    title: 'Probe',
    help: 'Shows what is on a wire. It never changes the network.',
    inputs: { x: 'any' },
    outputs: {},
    defaults: {},
  },
}

/** What each dataset hands out. */
export const DATASETS: Record<DatasetName, { title: string; inputs: number; task: Task; size: number }> = {
  'xor-corners': { title: 'XOR, four corners', inputs: 2, task: 'binary', size: 1 },
  groups: { title: 'Two groups', inputs: 2, task: 'binary', size: 1 },
  xor: { title: 'XOR clouds', inputs: 2, task: 'binary', size: 1 },
  circles: { title: 'Circles', inputs: 2, task: 'binary', size: 1 },
  moons: { title: 'Moons', inputs: 2, task: 'binary', size: 1 },
  spirals: { title: 'Spirals', inputs: 2, task: 'binary', size: 1 },
  blobs: { title: 'Three blobs', inputs: 2, task: 'classes', size: 3 },
  curve: { title: 'Noisy curve', inputs: 1, task: 'number', size: 1 },
  mnist: { title: 'MNIST digits', inputs: 784, task: 'classes', size: 10 },
}
