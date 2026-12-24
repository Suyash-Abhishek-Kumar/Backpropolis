import { describe, expect, it } from 'vitest'
import { chain } from './build'
import { addBlock, changeSettings, connect, emptyGraph, moveBlock, removeBlocks, removeWires, trainingKey, freeSpot, nearestSpot } from './edit'
import { fromFile, toFile } from './file'
import type { Graph } from './types'
import { validate } from './validate'

const net = () => chain({
  dataset: { name: 'moons' },
  layers: [{ type: 'dense', units: 4 }, { type: 'activation' }, { type: 'dense', units: 1 }],
  loss: 'binary-cross-entropy',
  optimizer: {},
})

/** Builds the same network by hand, block by block and wire by wire, as a user would. */
function byHand(): Graph {
  let g = emptyGraph()
  const add = (type: Parameters<typeof addBlock>[1]) => {
    const r = addBlock(g, type, { x: 0, y: 0 })
    g = r.graph
    return r.id
  }
  const wire = (from: string, fromPin: string, to: string, toPin: string) => {
    const r = connect(g, { from: { block: from, pin: fromPin }, to: { block: to, pin: toPin } })
    if ('refused' in r) throw new Error(r.refused)
    g = r.graph
  }
  const data = add('dataset'), d1 = add('dense'), act = add('activation'), d2 = add('dense'), loss = add('loss'), opt = add('optimizer')
  g = changeSettings(g, d2, { units: 1 })
  wire(data, 'x', d1, 'x')
  wire(d1, 'y', act, 'x')
  wire(act, 'y', d2, 'x')
  wire(d2, 'y', loss, 'prediction')
  wire(data, 'target', loss, 'target')
  wire(loss, 'loss', opt, 'loss')
  return g
}

describe('editing', () => {
  it('builds a valid network block by block', () => {
    const g = byHand()
    expect(g.blocks.map((b) => b.id)).toEqual(['dataset-1', 'dense-1', 'activation-1', 'dense-2', 'loss-1', 'optimizer-1'])
    expect(validate(g).ok).toBe(true)
  })

  it('gives new blocks their own copy of the defaults', () => {
    const a = addBlock(emptyGraph(), 'dense', { x: 0, y: 0 })
    const b = addBlock(a.graph, 'dense', { x: 0, y: 0 })
    expect(b.id).toBe('dense-2')
    const changed = changeSettings(b.graph, 'dense-1', { units: 99 })
    expect(changed.blocks[1].settings).toMatchObject({ units: 8 })
    expect(b.graph.blocks[0].settings).toMatchObject({ units: 8 })
  })

  it('refuses loops, wrong kinds and self wires, with a reason', () => {
    const g = net()
    const refused = (from: string, fromPin: string, to: string, toPin: string) => {
      const r = connect(g, { from: { block: from, pin: fromPin }, to: { block: to, pin: toPin } })
      return 'refused' in r ? r.refused : null
    }
    expect(refused('dense-3', 'y', 'dense-1', 'x')).toMatch(/loop/)
    expect(refused('dense-1', 'y', 'dense-1', 'x')).toMatch(/feed itself/)
    expect(refused('data', 'target', 'dense-1', 'x')).toMatch(/carries the right answers, but Dense's "x" needs values/)
    expect(refused('loss', 'loss', 'loss', 'target')).not.toBeNull()
    expect(refused('dense-1', 'nope', 'loss', 'target')).toMatch(/output pin/)
  })

  it('replaces the wire already in an input', () => {
    const g = net()
    const r = connect(g, { from: { block: 'dense-1', pin: 'y' }, to: { block: 'dense-3', pin: 'x' } })
    if ('refused' in r) throw new Error(r.refused)
    const into = r.graph.wires.filter((w) => w.to.block === 'dense-3')
    expect(into).toEqual([{ from: { block: 'dense-1', pin: 'y' }, to: { block: 'dense-3', pin: 'x' } }])
    expect(r.graph.wires.length).toBe(g.wires.length)
  })

  it('removes blocks with their wires, and single wires', () => {
    const g = net()
    const without = removeBlocks(g, ['activation-2'])
    expect(without.blocks.some((b) => b.id === 'activation-2')).toBe(false)
    expect(without.wires.some((w) => w.from.block === 'activation-2' || w.to.block === 'activation-2')).toBe(false)
    expect(validate(without).problems.some((p) => p.message.includes('needs something connected'))).toBe(true)
    expect(removeWires(g, [g.wires[0]]).wires.length).toBe(g.wires.length - 1)
  })

  it('never changes the graph it was given', () => {
    const g = net()
    const before = JSON.stringify(g)
    moveBlock(g, 'dense-1', { x: 5, y: 5 })
    changeSettings(g, 'dense-1', { units: 3 })
    removeBlocks(g, ['dense-1'])
    connect(g, { from: { block: 'dense-1', pin: 'y' }, to: { block: 'dense-3', pin: 'x' } })
    expect(JSON.stringify(g)).toBe(before)
  })

  it('tells apart changes that matter for training', () => {
    const g = net()
    expect(trainingKey(moveBlock(g, 'dense-1', { x: 300, y: 1 }))).toBe(trainingKey(g))
    const faster = changeSettings(g, 'optimizer', { learningRate: 0.5 })
    expect(trainingKey(faster)).not.toBe(trainingKey(g))
    expect(trainingKey(faster, true)).toBe(trainingKey(g, true))
    expect(trainingKey(changeSettings(g, 'optimizer', { kind: 'sgd' }), true)).not.toBe(trainingKey(g, true))
    expect(trainingKey(changeSettings(g, 'dense-1', { units: 5 }), true)).not.toBe(trainingKey(g, true))
  })
})

describe('files', () => {
  it('saves and opens a network unchanged', () => {
    const g = moveBlock(byHand(), 'dense-1', { x: 12, y: -40 })
    expect(fromFile(toFile(g))).toEqual(g)
  })

  it('fills in settings missing from older files and drops unknown ones', () => {
    const text = JSON.stringify({
      version: 1, seed: 3,
      blocks: [{ id: 'd', type: 'dense', settings: { units: 5, colour: 'red', bias: 'yes' } }],
      wires: [],
    })
    expect(fromFile(text).blocks[0]).toEqual({ id: 'd', type: 'dense', settings: { units: 5, bias: true, init: 'xavier', manual: null } })
  })

  it('explains files it cannot open', () => {
    expect(() => fromFile('not json')).toThrow(/not valid JSON/)
    expect(() => fromFile('{"blocks": 3}')).toThrow(/no blocks and wires/)
    expect(() => fromFile('{"version": 9, "blocks": [], "wires": []}')).toThrow(/newer version/)
    expect(() => fromFile('{"blocks": [{"id": "a", "type": "laser"}], "wires": []}')).toThrow(/"laser"/)
    expect(() => fromFile('{"blocks": [{"id": "a", "type": "probe"}, {"id": "a", "type": "probe"}], "wires": []}')).toThrow(/share the id/)
    expect(() => fromFile('{"blocks": [], "wires": [{"from": {}}]}')).toThrow(/Wire 1/)
  })

  it('keeps wiring mistakes for the validator to explain', () => {
    const text = JSON.stringify({ version: 1, seed: 1, blocks: [], wires: [{ from: { block: 'a', pin: 'y' }, to: { block: 'b', pin: 'x' } }] })
    expect(validate(fromFile(text)).problems[0].message).toMatch(/not connected to a block at both ends/)
  })
})

describe('finding room for a new block', () => {
  const at = (x: number, y: number) => addBlock(emptyGraph(), 'probe', { x, y }).graph
  it('moves right past blocks in the way, and stays put otherwise', () => {
    expect(freeSpot(emptyGraph(), { x: 5, y: 5 })).toEqual({ x: 5, y: 5 })
    expect(freeSpot(at(0, 0), { x: 10, y: 10 })).toEqual({ x: 210, y: 10 })
    expect(freeSpot(addBlock(at(0, 0), 'probe', { x: 300, y: 0 }).graph, { x: 10, y: 10 })).toEqual({ x: 510, y: 10 })
    expect(freeSpot(at(0, 400), { x: 10, y: 10 })).toEqual({ x: 10, y: 10 })
  })
  it('finds the nearest free place on any side', () => {
    expect(nearestSpot(emptyGraph(), { x: 5, y: 5 })).toEqual({ x: 5, y: 5 })
    expect(nearestSpot(at(0, 0), { x: 10, y: 10 })).toEqual({ x: 210, y: 10 })
    expect(nearestSpot(at(0, 0), { x: -10, y: 10 })).toEqual({ x: -210, y: 10 })
    expect(nearestSpot(at(0, 0), { x: 0, y: 100 })).toEqual({ x: 0, y: 130 })
  })
})
