import { BLOCKS } from './blocks'
import type { Block, BlockType, Graph, Settings } from './types'

type Layer = { [T in 'dense' | 'activation' | 'dropout' | 'softmax']: { type: T } & Partial<Settings[T]> }['dense' | 'activation' | 'dropout' | 'softmax']

/** Shorthand for a network that is one straight chain of layers. */
export function chain(options: {
  seed?: number
  dataset: Partial<Settings['dataset']>
  layers: Layer[]
  loss: Settings['loss']['kind']
  optimizer: Partial<Settings['optimizer']>
}): Graph {
  const block = <T extends BlockType>(id: string, type: T, settings: Partial<Settings[T]>) =>
    ({ id, type, settings: { ...BLOCKS[type].defaults, ...settings } }) as Block
  const layers = options.layers.map(({ type, ...settings }, i) => block(`${type}-${i + 1}`, type, settings))
  const graph: Graph = {
    version: 1,
    seed: options.seed ?? 1,
    blocks: [
      block('data', 'dataset', options.dataset),
      ...layers,
      block('loss', 'loss', { kind: options.loss }),
      block('optimizer', 'optimizer', options.optimizer),
    ],
    wires: [],
  }
  let from = { block: 'data', pin: 'x' }
  for (const l of layers) {
    graph.wires.push({ from, to: { block: l.id, pin: 'x' } })
    from = { block: l.id, pin: 'y' }
  }
  graph.wires.push(
    { from, to: { block: 'loss', pin: 'prediction' } },
    { from: { block: 'data', pin: 'target' }, to: { block: 'loss', pin: 'target' } },
    { from: { block: 'loss', pin: 'loss' }, to: { block: 'optimizer', pin: 'loss' } },
  )
  return graph
}
