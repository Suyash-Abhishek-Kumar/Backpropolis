// The graph model. It knows nothing about React, training or PyTorch:
// everything else in the project depends on this, never the other way round.

export type BlockType =
  | 'dataset' | 'dense' | 'activation' | 'dropout' | 'softmax' | 'loss' | 'optimizer' | 'probe'

export type DatasetName =
  | 'xor-corners' | 'groups' | 'xor' | 'circles' | 'moons' | 'spirals' | 'blobs' | 'curve' | 'mnist'

export type DatasetSettings = {
  name: DatasetName
  /** How many examples to make. Fixed for xor-corners. */
  samples: number
  noise: number
  /** Fractions held back. The rest is used for training. */
  validation: number
  test: number
  batchSize: number
  normalize: boolean
}
export type Init = 'zeros' | 'random' | 'xavier' | 'he' | 'manual'
/** Starting weights typed in by hand: one row per unit, one number per input. */
export type ManualWeights = { weights: number[][]; bias: number[] }
export type DenseSettings = {
  units: number
  bias: boolean
  init: Init
  /** Used when `init` is 'manual'. */
  manual: ManualWeights | null
}
export type ActivationSettings = { kind: 'relu' | 'sigmoid' | 'tanh' | 'step' }
export type DropoutSettings = { rate: number }
export type LossSettings = { kind: 'mse' | 'binary-cross-entropy' | 'cross-entropy' }
export type OptimizerSettings = {
  kind: 'sgd' | 'momentum' | 'adam'
  learningRate: number
  momentum: number
  weightDecay: number
}

export type Settings = {
  dataset: DatasetSettings
  dense: DenseSettings
  activation: ActivationSettings
  dropout: DropoutSettings
  softmax: object
  loss: LossSettings
  optimizer: OptimizerSettings
  probe: object
}

/** One block. `type` decides which settings it has. */
export type Block = {
  [T in BlockType]: { id: string; type: T; settings: Settings[T]; position?: { x: number; y: number } }
}[BlockType]
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>

export type PinRef = { block: string; pin: string }
export type Wire = { from: PinRef; to: PinRef }

export type Graph = {
  version: 1
  /** Makes every random choice repeatable: data, weights, shuffling, dropout. */
  seed: number
  blocks: Block[]
  wires: Wire[]
}

/** What travels along a wire. Sizes leave out the batch. */
export type WireShape =
  | { kind: 'values'; size: number }
  | { kind: 'target'; task: Task; size: number }
  | { kind: 'loss' }

/** For 'classes', size is the number of classes. */
export type Task = 'number' | 'binary' | 'classes'
