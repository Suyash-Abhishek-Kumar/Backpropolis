import { wireId } from '../graph/edit'
import type { Block, Graph } from '../graph/types'

/** When each wire's pulses travel, in turns: first left to right to the loss, then back again. */
export type Turns = { count: number; forward: Record<string, number>; back: Record<string, number> }

/** `order` has every block after the ones it needs. */
export function turns(graph: Graph, order: readonly Block[]): Turns {
  const depth = new Map<string, number>()
  for (const b of order) {
    const before = graph.wires.filter((w) => w.to.block === b.id).map((w) => depth.get(w.from.block) ?? 0)
    depth.set(b.id, before.length ? Math.max(...before) + 1 : 0)
  }
  const loss = depth.get(order.find((b) => b.type === 'loss')?.id ?? '') ?? 0
  const count = Math.max(1, loss * 2, ...[...depth.values()])
  const forward: Turns['forward'] = {}
  const back: Turns['back'] = {}
  for (const w of graph.wires) {
    // A wire waits until everything else its block needs is on its way too.
    const turn = Math.max(0, (depth.get(w.to.block) ?? 1) - 1)
    forward[wireId(w)] = turn
    back[wireId(w)] = Math.max(0, loss * 2 - 1 - turn)
  }
  return { count, forward, back }
}
