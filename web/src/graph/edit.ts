// Changes to a graph. Each one returns a new graph and leaves the old one
// alone, which is what makes undo simple.
import { BLOCKS } from './blocks'
import type { Block, BlockType, Graph, Wire } from './types'
import { KIND, own } from './validate'

export type Position = { x: number; y: number }

export const wireId = (w: Wire) => `${w.from.block}.${w.from.pin}>${w.to.block}.${w.to.pin}`
export const sameWire = (a: Wire, b: Wire) => wireId(a) === wireId(b)

export const emptyGraph = (seed = 1): Graph => ({ version: 1, seed, blocks: [], wires: [] })

/** The first free id such as "dense-3". */
export function newId(graph: Graph, type: BlockType): string {
  for (let n = 1; ; n++) {
    const id = `${type}-${n}`
    if (!graph.blocks.some((b) => b.id === id)) return id
  }
}

export function addBlock(graph: Graph, type: BlockType, position: Position): { graph: Graph; id: string } {
  const id = newId(graph, type)
  const block = { id, type, settings: structuredClone(BLOCKS[type].defaults), position } as Block
  return { graph: { ...graph, blocks: [...graph.blocks, block] }, id }
}

/** Room for one block and a gap around it. A Dataset with a long label is the tallest, at about 150. */
const WIDTH = 210, HEIGHT = 160

/** The nearest place to the right, or `from` itself, where a new block covers no other. */
export function freeSpot(graph: Graph, from: Position): Position {
  let { x } = from
  for (;;) {
    const inTheWay = graph.blocks.find(({ position: p }) => p && Math.abs(p.x - x) < WIDTH && Math.abs(p.y - from.y) < HEIGHT)
    if (!inTheWay) return { x, y: from.y }
    x = inTheWay.position!.x + WIDTH
  }
}

/** The nearest free place in any direction. Sideways is preferred, since networks run left to right. */
export function nearestSpot(graph: Graph, from: Position): Position {
  const taken = graph.blocks.flatMap((b) => b.position ?? [])
  const free = (x: number, y: number) => !taken.some((p) => Math.abs(p.x - x) < WIDTH && Math.abs(p.y - y) < HEIGHT)
  const cost = (p: Position) => Math.abs(p.x - from.x) + 2 * Math.abs(p.y - from.y)
  const xs = [from.x, ...taken.flatMap((p) => [p.x + WIDTH, p.x - WIDTH])]
  const ys = [from.y, ...taken.flatMap((p) => [p.y + HEIGHT, p.y - HEIGHT])]
  const spots = xs.flatMap((x) => ys.filter((y) => free(x, y)).map((y) => ({ x, y })))
  return spots.reduce((a, b) => (cost(b) < cost(a) ? b : a))
}

/** Removes the blocks and every wire touching them. */
export function removeBlocks(graph: Graph, ids: readonly string[]): Graph {
  const gone = new Set(ids)
  return {
    ...graph,
    blocks: graph.blocks.filter((b) => !gone.has(b.id)),
    wires: graph.wires.filter((w) => !gone.has(w.from.block) && !gone.has(w.to.block)),
  }
}

export function removeWires(graph: Graph, wires: readonly Wire[]): Graph {
  const gone = new Set(wires.map(wireId))
  return { ...graph, wires: graph.wires.filter((w) => !gone.has(wireId(w))) }
}

export function moveBlock(graph: Graph, id: string, position: Position): Graph {
  return { ...graph, blocks: graph.blocks.map((b) => (b.id === id ? { ...b, position } : b)) }
}

export function changeSettings(graph: Graph, id: string, patch: Record<string, unknown>): Graph {
  return {
    ...graph,
    blocks: graph.blocks.map((b) => (b.id === id ? ({ ...b, settings: { ...b.settings, ...patch } } as Block) : b)),
  }
}

/**
 * Adds a wire, or explains why it can't exist. A wire into an input that is
 * already taken replaces the old one, since each input takes only one.
 */
export function connect(graph: Graph, wire: Wire): { graph: Graph } | { refused: string } {
  const from = graph.blocks.find((b) => b.id === wire.from.block)
  const to = graph.blocks.find((b) => b.id === wire.to.block)
  const out = from && own(BLOCKS[from.type].outputs, wire.from.pin)
  const into = to && own(BLOCKS[to.type].inputs, wire.to.pin)
  if (!from || !to || !out || !into) return { refused: 'A wire has to go from an output pin (right side) to an input pin (left side).' }
  const name = (b: Block) => BLOCKS[b.type].title
  if (from.id === to.id) return { refused: `A block can't feed itself. Values have to flow one way, from the data to the loss.` }
  if (into !== 'any' && into !== out) {
    return { refused: `${name(from)}'s "${wire.from.pin}" carries ${KIND[out]}, but ${name(to)}'s "${wire.to.pin}" needs ${KIND[into]}.` }
  }
  if (reaches(graph, to.id, from.id)) {
    return { refused: 'That would make a loop. Values have to flow one way, from the data to the loss.' }
  }
  if (graph.wires.some((w) => sameWire(w, wire))) return { graph }
  const others = graph.wires.filter((w) => !(w.to.block === wire.to.block && w.to.pin === wire.to.pin))
  return { graph: { ...graph, wires: [...others, wire] } }
}

/** Can values flow from one block to the other along existing wires? */
function reaches(graph: Graph, start: string, goal: string): boolean {
  const seen = new Set<string>()
  const waiting = [start]
  while (waiting.length) {
    const id = waiting.pop()!
    if (id === goal) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const w of graph.wires) if (w.from.block === id) waiting.push(w.to.block)
  }
  return false
}

/**
 * The graph without anything that doesn't change what it learns, such as
 * block positions. Two graphs with the same key train identically.
 */
export function trainingKey(graph: Graph, ignoreLiveSettings = false): string {
  return JSON.stringify({
    seed: graph.seed,
    blocks: graph.blocks.map(({ id, type, settings }) => {
      if (ignoreLiveSettings && type === 'optimizer') return { id, type, kind: settings.kind }
      return { id, type, settings }
    }),
    wires: graph.wires.map(wireId).sort(),
  })
}
