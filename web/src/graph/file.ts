// Saving and opening networks as JSON files.
import { BLOCKS } from './blocks'
import type { Block, BlockType, Graph, Wire } from './types'

export const FILE_VERSION = 1

export function toFile(graph: Graph): string {
  return JSON.stringify(graph, null, 2) + '\n'
}

/**
 * Reads a saved network. Missing settings get their defaults, so older files
 * keep working. Wiring mistakes are left in: the validator explains those.
 */
export function fromFile(text: string): Graph {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a saved network: it is not valid JSON.')
  }
  if (!isObject(data) || !Array.isArray(data.blocks) || !Array.isArray(data.wires)) {
    throw new Error('This file is not a saved network: it has no blocks and wires.')
  }
  if (typeof data.version === 'number' && data.version > FILE_VERSION) {
    throw new Error('This file was saved by a newer version of Backpropolis.')
  }

  const ids = new Set<string>()
  const blocks = data.blocks.map((raw, i): Block => {
    if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.type !== 'string') {
      throw new Error(`Block ${i + 1} in the file has no id or type.`)
    }
    if (!Object.hasOwn(BLOCKS, raw.type)) throw new Error(`The file uses a block this version doesn't have: "${raw.type}".`)
    if (ids.has(raw.id)) throw new Error(`Two blocks in the file share the id "${raw.id}".`)
    ids.add(raw.id)
    const type = raw.type as BlockType
    const defaults = BLOCKS[type].defaults as Record<string, unknown>
    const saved = isObject(raw.settings) ? raw.settings : {}
    // Keep only settings this block has, of the right kind.
    const settings = Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [key, typeof saved[key] === typeof value ? saved[key] : value]),
    )
    const p = raw.position
    const position = isObject(p) && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : undefined
    return { id: raw.id, type, settings, ...(position && { position }) } as Block
  })

  const pin = (v: unknown) => isObject(v) && typeof v.block === 'string' && typeof v.pin === 'string'
  const wires = data.wires.map((raw, i): Wire => {
    if (!isObject(raw) || !pin(raw.from) || !pin(raw.to)) throw new Error(`Wire ${i + 1} in the file is incomplete.`)
    const end = (v: Record<string, unknown>) => ({ block: v.block as string, pin: v.pin as string })
    return { from: end(raw.from as Record<string, unknown>), to: end(raw.to as Record<string, unknown>) }
  })

  const seed = typeof data.seed === 'number' && Number.isInteger(data.seed) ? data.seed : 1
  return { version: FILE_VERSION, seed, blocks, wires }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
