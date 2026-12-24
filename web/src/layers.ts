import type { ActivationSettings, BlockOf } from './graph/types'
import type { DenseLayout } from './engine/network'
import type { Session } from './engine/session'

/** One column of neurons: a Dense block together with the activation after it. */
export type LayerView = {
  title: string
  layout: DenseLayout
  /** Which function bends the sums, if any. */
  bend: ActivationSettings['kind'] | null
  isOutput: boolean
  /** The numbers below are for one example: the first in the batch. */
  inputs: Float64Array
  sums: Float64Array
  values: Float64Array
  /** How this example's loss changes with each sum, and with each value. */
  blame: Float64Array
  valueBlame: Float64Array
}

/** Reads a straight chain of Dense and Activation blocks as columns of neurons. */
export function layersOf(session: Session): LayerView[] {
  const { network, detail, graph } = session
  const row = (a: Float64Array, size: number) => a.slice(0, size)
  // The batch loss is an average, so undo the division to get one example's share.
  const share = (id: string, size: number) => row(detail.blame.get(id)!, size).map((v) => v * detail.count)
  return network.dense.map((layout) => {
    const after = graph.wires.find((w) => w.from.block === layout.block)!.to.block
    const next = graph.blocks.find((b) => b.id === after)
    const activation = next?.type === 'activation' ? (next as BlockOf<'activation'>) : null
    const isOutput = layout.block === network.prediction
    const source = graph.wires.find((w) => w.to.block === layout.block)!.from.block
    const sums = row(detail.outputs.get(layout.block)!, layout.units)
    const values = isOutput ? network.readable(sums) : activation ? row(detail.outputs.get(activation.id)!, layout.units) : sums
    const blame = share(layout.block, layout.units)
    const bend = isOutput ? 'sigmoid' : (activation?.settings.kind ?? null)
    return {
      title: `DENSE ${layout.units}${bend ? ` + ${bend.toUpperCase()}` : ''}`,
      layout, bend, isOutput,
      inputs: row(detail.outputs.get(source)!, layout.inputs),
      sums, values, blame,
      valueBlame: activation ? share(activation.id, layout.units) : blame,
    }
  })
}

export const weightIndex = (l: DenseLayout, from: number, to: number) => l.weights + to * l.inputs + from
