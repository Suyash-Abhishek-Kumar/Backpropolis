import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { STARTERS } from '../editor/starters'
import { changeSettings } from '../graph/edit'
import { validate } from '../graph/validate'
import { parseMnist } from './datasets'
import { Trainer } from './trainer'

const mnist = () => parseMnist(gunzipSync(readFileSync(new URL('../../public/data/mnist-6000.bin', import.meta.url))))
const starter = (id: string) => STARTERS.find((s) => s.id === id)!.graph()

describe('starters', () => {
  it('are all valid, except the empty canvas, and laid out', () => {
    for (const s of STARTERS) {
      const g = s.graph()
      expect(validate(g).ok, s.id).toBe(s.id === 'empty' ? false : true)
      expect(g.blocks.every((b) => b.position), s.id).toBe(true)
    }
  })

  it.each([['moons', 0.95], ['blobs', 0.95]])('%s learns in a few hundred steps', (id, target) => {
    const t = new Trainer(starter(id))
    t.run(400, Infinity)
    expect(t.session.measured.validation!.accuracy).toBeGreaterThanOrEqual(target)
  })

  it('the curve learns its shape', () => {
    const t = new Trainer(starter('curve'))
    const start = t.session.measured.validation!.loss
    t.run(600, Infinity)
    expect(t.session.measured.validation!.loss).toBeLessThan(start / 5)
  })
})

describe('trainer', () => {
  it('draws the plane for two inputs, a line for one, and nothing for digits', () => {
    const moons = new Trainer(starter('moons'))
    expect(moons.info.picture.kind).toBe('plane')
    expect(moons.view()!.classes).toBe(1)
    expect(moons.view()!.values.length).toBe(48 * 48)
    const blobs = new Trainer(starter('blobs'))
    expect(blobs.view()!.classes).toBe(3)
    expect(new Trainer(starter('curve')).info.picture.kind).toBe('curve')
    expect(new Trainer(starter('mnist'), mnist()).view()).toBeNull()
  })

  it('shows two-class cross-entropy as one value per cell', () => {
    let g = starter('moons')
    g = changeSettings(g, 'dense-3', { units: 2 })
    g = changeSettings(g, 'loss', { kind: 'cross-entropy' })
    const v = new Trainer(g).view()!
    expect(v.classes).toBe(1)
    expect(v.values.every((p) => p >= 0 && p <= 1)).toBe(true)
  })

  it('sends only new measurements, and resends after a setting change', () => {
    const t = new Trainer(starter('moons'))
    const first = t.status(false, false)
    expect(first.measurementsFrom).toBe(0)
    expect(first.measurements.length).toBe(1)
    t.run(20, Infinity)
    const second = t.status(true, true)
    expect(second.measurementsFrom).toBe(1)
    expect(second.measurements.at(-1)!.step).toBe(20)
    expect(second.view).not.toBeNull()

    t.goTo(10)
    t.change({ learningRate: 0.1 })
    const third = t.status(false, false)
    expect(third.measurementsFrom).toBeLessThanOrEqual(11)
    expect(third.reached).toBe(10)
    expect(third.settings.learningRate).toBe(0.1)
  })

  it('stops when training blows up', () => {
    const g = changeSettings(starter('moons'), 'optimizer', { kind: 'sgd', learningRate: 1e6 })
    const t = new Trainer(g)
    expect(t.run(1000, Infinity)).toBe(false)
    expect(t.status(false, false).diverged).toBe(true)
  })
})
