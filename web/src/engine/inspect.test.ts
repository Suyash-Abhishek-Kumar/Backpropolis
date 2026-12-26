import { describe, expect, it } from 'vitest'
import { STARTERS } from '../editor/starters'
import { changeSettings, wireId } from '../graph/edit'
import { fromFile, toFile } from '../graph/file'
import { validate } from '../graph/validate'
import { inspect, readProbes, readWires, Trainer } from './trainer'

const byHand = () => STARTERS.find((s) => s.id === 'xor-by-hand')!.graph()
const moons = () => STARTERS.find((s) => s.id === 'moons')!.graph()

describe('XOR by hand', () => {
  it('is right on all four corners before any training, with a warning about Step', () => {
    const g = byHand()
    const v = validate(g)
    expect(v.ok).toBe(true)
    expect(v.problems.filter((p) => p.level === 'warning' && /Step is flat/.test(p.message)).length).toBe(2)
    const t = new Trainer(g)
    expect(Array.from(t.session.predict(Float64Array.of(0, 0, 0, 1, 1, 0, 1, 1)))).toEqual([0, 1, 1, 0])
    expect(t.session.measured.train).toEqual({ loss: 0, accuracy: 1 })
  })

  it('never changes its weights, because no gradient gets through a step', () => {
    const g = changeSettings(byHand(), 'dense-3', { manual: { weights: [[1, 1]], bias: [-0.5] } }) // OR, not AND: wrong on (0,0) and (1,1)
    const t = new Trainer(g)
    expect(t.session.measured.train.accuracy).toBe(0.5)
    const before = t.session.before.slice()
    t.run(50, Infinity)
    expect(t.session.detail.gradients.every((x) => x === 0)).toBe(true)
    expect(Array.from(t.session.before)).toEqual(Array.from(before))
  })

  it('shows the hidden layer on its probe and the sums inside the first layer', () => {
    const t = new Trainer(byHand())
    const reading = readProbes(t.session)['probe-1']
    expect(reading.kind).toBe('values')
    const peek = inspect(t.session, 'dense-1')!
    expect(peek.dense!.weights).toEqual([[1, 1], [-1, -1]])
    expect(peek.dense!.bias).toEqual([-0.5, 1.5])
    const [a, b] = peek.input!.values
    expect(peek.output!.values).toEqual([a + b - 0.5, -a - b + 1.5])
    const after = inspect(t.session, 'activation-2')!
    expect(after.output!.values).toEqual(peek.output!.values.map((z) => (z > 0 ? 1 : 0)))
    expect(after.blame!.every((x) => x === 0)).toBe(true)
    if (reading.kind === 'values') expect(reading.values).toEqual(after.output!.values)
  })

  it('saves and opens typed-in weights', () => {
    const g = byHand()
    expect(fromFile(toFile(g))).toEqual(g)
  })
})

describe('typed-in weights', () => {
  it('must fit the block', () => {
    const g = changeSettings(moons(), 'dense-1', { init: 'manual', manual: { weights: [[1, 2]], bias: [0] } })
    expect(validate(g).problems.find((p) => p.block === 'dense-1')!.message).toMatch(/needs 8 rows of 2 weights and a bias/)
    const missing = changeSettings(moons(), 'dense-1', { init: 'manual', manual: null })
    expect(validate(missing).ok).toBe(false)
    const notNumbers = changeSettings(moons(), 'dense-3', { init: 'manual', manual: { weights: [Array(8).fill(NaN)], bias: [0] } })
    expect(validate(notNumbers).ok).toBe(false)
  })

  it('are where training starts, and training moves them', () => {
    const weights = Array.from({ length: 8 }, (_, u) => [u / 10, -u / 10])
    const g = changeSettings(moons(), 'dense-1', { init: 'manual', manual: { weights, bias: Array(8).fill(0.1) } })
    const t = new Trainer(g)
    expect(inspect(t.session, 'dense-1')!.dense!.weights).toEqual(weights)
    t.run(20, Infinity)
    expect(inspect(t.session, 'dense-1')!.dense!.weights).not.toEqual(weights)
  })
})

describe('inspecting', () => {
  it('describes every kind of block, and sums up big ones', () => {
    const t = new Trainer(moons())
    t.run(5, Infinity)
    const s = t.session
    for (const b of s.graph.blocks) expect(inspect(s, b.id), b.id).not.toBeNull()
    expect(inspect(s, 'data')!.dataset!.batch).toBe(10)
    expect(inspect(s, 'loss')!.loss!.value).toBeCloseTo(s.detail.loss, 12)
    expect(inspect(s, 'optimizer')!.optimizer!.gradientSize).toBeGreaterThan(0)
    const d = inspect(s, 'dense-1')!.dense!
    expect(d.gradientSpread.counts.reduce((a, b) => a + b)).toBe(16)
    expect(inspect(s, 'nope')).toBeNull()
  })

  it('reports only when asked, and keeps the trainer in step', () => {
    const t = new Trainer(byHand())
    expect(t.status(false, true).peek).toBeNull()
    t.inspecting = 'dense-3'
    expect(t.status(false, true).peek!.block).toBe('dense-3')
    expect(t.status(true, false).peek).toBeNull()
  })
})

describe('What the wires carry', () => {
  it('matches the numbers inside the blocks, going forward and back', () => {
    const t = new Trainer(moons())
    t.run(5, Infinity)
    const wires = readWires(t.session)
    expect(Object.keys(wires).length).toBe(t.session.graph.wires.length)
    for (const w of t.session.graph.wires.filter((w) => w.from.pin === 'y')) {
      const { forward, back } = wires[wireId(w)]
      const peek = inspect(t.session, w.from.block)!
      expect(forward).toEqual({ kind: 'values', ...peek.output! })
      expect(back).toEqual(peek.blame)
    }
    const at = (from: string) => wires[wireId(t.session.graph.wires.find((w) => `${w.from.block}.${w.from.pin}` === from)!)]
    expect(at('data.x').back).toBeNull()
    expect(at('data.target')).toEqual({ forward: { kind: 'target', value: t.session.detail.batch.y[0] }, back: null })
    expect(at('loss.loss')).toEqual({ forward: { kind: 'loss', value: t.session.detail.loss }, back: null })
  })

  it('sends no gradient to a probe, and a zero one through a step', () => {
    const t = new Trainer(byHand())
    const wires = readWires(t.session)
    expect(wires['activation-2.y>probe-1.x'].forward).toEqual(readProbes(t.session)['probe-1'])
    expect(wires['activation-2.y>probe-1.x'].back).toBeNull()
    expect(wires['activation-2.y>dense-3.x'].back).toEqual([0, 0].map(() => expect.closeTo(0, 12)))
  })
})
