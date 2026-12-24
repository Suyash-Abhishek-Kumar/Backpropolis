// Short words about blocks and wires, for the canvas and inspector.
import { BLOCKS, DATASETS } from '../graph/blocks'
import type { Block, BlockType, Graph, WireShape } from '../graph/types'
import { pinKey, type Validation } from '../graph/validate'

export type Family = 'data' | 'layers' | 'activations' | 'training' | 'viewing'

export const FAMILY: Record<BlockType, Family> = {
  dataset: 'data',
  dense: 'layers',
  dropout: 'layers',
  activation: 'activations',
  softmax: 'activations',
  loss: 'training',
  optimizer: 'training',
  probe: 'viewing',
}

export const ACTIVATIONS = { relu: 'ReLU', sigmoid: 'Sigmoid', tanh: 'Tanh', step: 'Step' } as const
export const LOSSES = {
  mse: 'Mean squared error',
  'binary-cross-entropy': 'Binary cross-entropy',
  'cross-entropy': 'Cross-entropy',
} as const
export const OPTIMIZERS = { sgd: 'SGD', momentum: 'SGD with momentum', adam: 'Adam' } as const

/** Parameters in a Dense block, or null while its input size is unknown. */
export function parametersOf(block: Block, graph: Graph, validation: Validation): number | null {
  if (block.type !== 'dense') return null
  const wire = graph.wires.find((w) => w.to.block === block.id && w.to.pin === 'x')
  const shape = wire && validation.shapes.get(pinKey(wire.from.block, wire.from.pin))
  if (shape?.kind !== 'values') return null
  return (shape.size + (block.settings.bias ? 1 : 0)) * block.settings.units
}

export function summary(block: Block, parameters: number | null): string {
  switch (block.type) {
    case 'dataset': {
      const s = block.settings
      return `${DATASETS[s.name]?.title ?? s.name}\n${s.name === 'xor-corners' ? 4 : s.samples} examples, batch ${s.batchSize}`
    }
    case 'dense':
      return `${block.settings.units} unit${block.settings.units === 1 ? '' : 's'}${block.settings.init === 'manual' ? ', weights by hand' : ''}` +
        (parameters === null ? '' : `\n${parameters.toLocaleString('en')} parameters`)
    case 'activation':
      return ACTIVATIONS[block.settings.kind]
    case 'dropout':
      return `Drops ${Math.round(block.settings.rate * 100)}%`
    case 'softmax':
      return 'Scores to probabilities'
    case 'loss':
      return LOSSES[block.settings.kind]
    case 'optimizer':
      return `${OPTIMIZERS[block.settings.kind]}\nrate ${block.settings.learningRate}`
    case 'probe':
      return 'Watches a wire'
  }
}

/** What a wire carries, in a few characters. The batch size is left out. */
export function shapeLabel(shape: WireShape | undefined): string {
  if (!shape) return '?'
  if (shape.kind === 'loss') return 'loss'
  if (shape.kind === 'target') return shape.task === 'classes' ? `answers (${shape.size} classes)` : 'answers'
  return `${shape.size} value${shape.size === 1 ? '' : 's'}`
}

export const title = (block: Block) => BLOCKS[block.type].title
