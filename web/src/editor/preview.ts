import { makeData } from '../engine/datasets'
import type { Picture } from '../engine/protocol'
import { DATASETS } from '../graph/blocks'
import type { DatasetSettings, Graph } from '../graph/types'
import { settingProblems } from '../graph/validate'

/**
 * The examples a Probe sees when it is wired straight to a Dataset with two
 * inputs, or null. Needs no training, so it works on a half-built network.
 */
export function dataSeenBy(graph: Graph, probe: string): Picture | null {
  const wire = graph.wires.find((w) => w.to.block === probe)
  const from = wire && graph.blocks.find((b) => b.id === wire.from.block)
  if (from?.type !== 'dataset' || wire?.from.pin !== 'x' || settingProblems(from).length) return null
  if (DATASETS[from.settings.name].inputs !== 2) return null
  return pictureOf(from.settings, graph.seed)
}

// The canvas asks again on every change, such as dragging a block.
let last: { key: string; picture: Picture } | null = null

/** The training examples as a picture, or null when they can't be drawn. */
export function pictureOf(settings: DatasetSettings, seed: number): Picture | null {
  if (settings.name === 'mnist' || settingProblems({ id: '', type: 'dataset', settings }).length) return null
  if (settings.name === 'curve') {
    const { train } = makeData({ ...settings, normalize: false }, seed)
    return { kind: 'curve', low: -1.1, high: 1.1, steps: 2, x: Float32Array.from(train.x), y: Float32Array.from(train.y) }
  }
  const key = JSON.stringify([settings, seed])
  if (last?.key !== key) {
    const { train } = makeData({ ...settings, normalize: false }, seed)
    const x = Float32Array.from(train.x)
    const across = x.filter((_, i) => i % 2 === 0), up = x.filter((_, i) => i % 2 === 1)
    const low = [Math.min(...across), Math.min(...up)], high = [Math.max(...across), Math.max(...up)]
    const span = Math.max(high[0] - low[0], high[1] - low[1]) * 1.1 || 1
    const start = (i: number) => (low[i] + high[i] - span) / 2
    last = { key, picture: { kind: 'plane', low: [start(0), start(1)], span, grid: 1, x, labels: Float32Array.from(train.y) } }
  }
  return last.picture
}
