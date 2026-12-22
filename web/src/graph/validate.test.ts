import { describe, expect, it } from 'vitest'
import { chain } from './build'
import type { Block, Graph } from './types'
import { validate } from './validate'

const good = () =>
  chain({
    dataset: { name: 'moons' },
    layers: [{ type: 'dense', units: 8 }, { type: 'activation' }, { type: 'dense', units: 1 }],
    loss: 'binary-cross-entropy',
    optimizer: {},
  })
const messages = (g: Graph, level: 'error' | 'warning' = 'error') =>
  validate(g).problems.filter((p) => p.level === level).map((p) => p.message).join('\n')
const set = (g: Graph, id: string, settings: object) => {
  const b = g.blocks.find((b) => b.id === id)!
  b.settings = { ...b.settings, ...settings } as never
  return g
}

describe('validate', () => {
  it('accepts a good graph and works out every shape', () => {
    const v = validate(good())
    expect(v.problems).toEqual([])
    expect(v.shapes.get('dense-1.y')).toEqual({ kind: 'values', size: 8 })
    expect(v.shapes.get('dense-3.y')).toEqual({ kind: 'values', size: 1 })
  })

  it('does not depend on the order blocks were added', () => {
    const g = good()
    g.blocks.reverse()
    expect(validate(g).order.map((b) => b.id).indexOf('dense-1')).toBeLessThan(
      validate(g).order.map((b) => b.id).indexOf('dense-3'))
    expect(validate(g).ok).toBe(true)
  })

  it('explains a prediction of the wrong size', () => {
    expect(messages(set(good(), 'dense-3', { units: 4 }))).toContain('needs 1 value, but the prediction has 4')
    const blobs = set(set(good(), 'data', { name: 'blobs' }), 'loss', { kind: 'cross-entropy' })
    expect(messages(blobs)).toContain('There are 3 classes')
  })

  it('explains a loss that does not suit the data', () => {
    expect(messages(set(good(), 'data', { name: 'curve' }))).toContain('exactly two classes')
    expect(messages(set(set(good(), 'data', { name: 'mnist' }), 'loss', { kind: 'mse' }))).toContain('Use cross-entropy')
  })

  it('finds missing wires, loops and double wires', () => {
    const missing = good()
    missing.wires.shift()
    expect(messages(missing)).toContain('Dense needs something connected to "x"')

    const loop = good()
    loop.wires[0] = { from: { block: 'dense-3', pin: 'y' }, to: { block: 'dense-1', pin: 'x' } }
    expect(messages(loop)).toContain('wired in a loop')

    const double = good()
    double.wires.push({ from: { block: 'data', pin: 'x' }, to: { block: 'dense-3', pin: 'x' } })
    expect(messages(double)).toContain('already has a wire')
  })

  it('refuses to connect different kinds of pin, or pins that do not exist', () => {
    const g = good()
    g.wires[0] = { from: { block: 'data', pin: 'target' }, to: { block: 'dense-1', pin: 'x' } }
    expect(messages(g)).toContain('carries the right answers')
    g.wires[0] = { from: { block: 'data', pin: 'constructor' }, to: { block: 'dense-1', pin: 'x' } }
    expect(messages(g)).toContain('not connected to a block at both ends')
  })

  it('needs exactly one dataset, loss and optimizer', () => {
    const g = good()
    g.blocks = g.blocks.filter((b) => b.type !== 'optimizer')
    expect(messages(g)).toContain('needs an Optimizer block')
    const two = good()
    two.blocks.push({ ...two.blocks[0], id: 'data-2' } as Block)
    expect(messages(two)).toContain('Only one Dataset block')
  })

  it('checks settings', () => {
    expect(messages(set(good(), 'dense-1', { units: 0 }))).toContain('Units')
    expect(messages(set(good(), 'optimizer', { learningRate: NaN }))).toContain('Learning rate')
    expect(messages(set(good(), 'data', { validation: 0.5, test: 0.5 }))).toContain('at least 10%')
  })

  it('warns about bad ideas but lets them run', () => {
    const g = chain({
      dataset: { name: 'blobs' }, layers: [{ type: 'dense', units: 3 }, { type: 'softmax' }],
      loss: 'cross-entropy', optimizer: {},
    })
    expect(validate(g).ok).toBe(true)
    expect(messages(g, 'warning')).toContain('already applies softmax')

    const spare = good()
    spare.blocks.push({ id: 'spare', type: 'dense', settings: { units: 2, bias: true, init: 'he' } })
    spare.wires.push({ from: { block: 'data', pin: 'x' }, to: { block: 'spare', pin: 'x' } })
    expect(validate(spare).ok).toBe(true)
    expect(messages(spare, 'warning')).toContain("won't learn")
  })
})
