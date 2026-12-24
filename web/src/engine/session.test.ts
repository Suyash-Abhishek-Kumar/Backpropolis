import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { chain } from '../graph/build'
import type { Graph, Settings } from '../graph/types'
import { batchIndices, makeData, parseMnist } from './datasets'
import { Session, UPDATE } from './session'

const mnist = () => parseMnist(gunzipSync(readFileSync(new URL('../../public/data/mnist-6000.bin', import.meta.url))))

const moons = (optimizer: Partial<Settings['optimizer']> = {}, seed = 1) =>
  chain({
    seed, dataset: { name: 'moons' },
    layers: [
      { type: 'dense', units: 8 }, { type: 'activation', kind: 'tanh' }, { type: 'dropout', rate: 0.1 },
      { type: 'dense', units: 1 },
    ],
    loss: 'binary-cross-entropy', optimizer: { learningRate: 0.03, ...optimizer },
  })
const run = (s: Session, steps: number) => {
  for (let i = 0; i < steps; i++) if (!s.nextStep()) break
  return s
}

describe('rewind', () => {
  it.each(['sgd', 'momentum', 'adam'] as const)('gives identical weights with %s and dropout', (kind) => {
    const s = run(new Session(moons({ kind })), 100)
    const end = s.before
    s.goTo(47)
    expect(s.before).toEqual(run(new Session(moons({ kind })), 47).before)
    expect(s.reached).toBe(100)
    run(s, 53)
    expect(s.before).toEqual(end)
    expect(s.batchLosses.length).toBe(100)
    expect(s.measurements.map((m) => m.step)).toEqual(Array.from({ length: 101 }, (_, i) => i))
  })

  it('replays earlier setting changes, and drops a future that no longer fits', () => {
    const s = run(new Session(moons()), 33)
    s.change({ learningRate: 0.2 })
    run(s, 34)
    const at60 = (s.goTo(60), s.before)
    s.goTo(10)
    s.goTo(60)
    expect(s.before).toEqual(at60)
    expect(s.settings.learningRate).toBe(0.2)
    s.goTo(20)
    expect(s.settings.learningRate).toBe(0.03)

    s.change({ learningRate: 0.5 })
    expect([s.reached, s.batchLosses.length, s.measurements.at(-1)!.step]).toEqual([20, 20, 20])
    run(s, 25)
    expect(s.settings.learningRate).toBe(0.5)
    const end = s.before
    s.goTo(5)
    s.goTo(45)
    expect(s.before).toEqual(end)
  })

  it('applies a change made after the update to the next step', () => {
    const s = new Session(moons())
    for (let i = 0; i < UPDATE; i++) s.nextPhase()
    const after = s.current
    s.change({ learningRate: 0.5 })
    expect(s.settings.learningRate).toBe(0.03)
    s.nextPhase()
    expect(s.before).toEqual(after)
    expect(s.settings.learningRate).toBe(0.5)
  })

  it('moves one phase at a time in both directions', () => {
    const s = run(new Session(moons()), 12)
    const here = s.before
    s.previousPhase()
    expect([s.step, s.phase]).toEqual([11, UPDATE])
    expect(s.current).toEqual(here)
    s.previousPhase()
    expect(s.current).not.toEqual(here)
    s.nextPhase()
    s.nextPhase()
    expect([s.step, s.phase]).toEqual([12, 0])
    expect(s.before).toEqual(here)
    for (let i = 0; i < 100; i++) s.previousPhase()
    expect([s.step, s.phase]).toEqual([0, 0])
  })

  it('still works when memory is tight', () => {
    const tight = run(new Session(moons(), { snapshotBudget: 10_000 }), 1000)
    const roomy = run(new Session(moons()), 1000)
    for (const step of [990, 503, 7, 1000]) {
      tight.goTo(step)
      roomy.goTo(step)
      expect(tight.before).toEqual(roomy.before)
    }
  })
})

describe('data', () => {
  it('splits without overlap and is repeatable', () => {
    const settings = { name: 'spirals', samples: 200, noise: 0, validation: 0.2, test: 0.1, batchSize: 7, normalize: false } as const
    const d = makeData(settings, 5)
    expect([d.train.count, d.validation.count, d.test.count]).toEqual([140, 40, 20])
    const points = [d.train, d.validation, d.test].flatMap((e) => Array.from({ length: e.count }, (_, i) => `${e.x[i * 2]},${e.x[i * 2 + 1]}`))
    expect(new Set(points).size).toBe(200)
    expect(makeData(settings, 5)).toEqual(d)
    expect(makeData({ ...settings, noise: 0.1 }, 6).train.x).not.toEqual(d.train.x)
  })

  it('shows every example once per epoch', () => {
    for (const epoch of [0, 1, 5]) {
      const seen = [0, 1, 2, 3].flatMap((i) => [...batchIndices(10, 3, 1, epoch * 4 + i)])
      expect(seen.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    }
  })

  it('reads MNIST with every digit equally common', () => {
    const { labels } = mnist()
    for (let digit = 0; digit < 10; digit++) {
      expect(labels.subarray(0, 5000).filter((l) => l === digit).length).toBe(500)
      expect(labels.subarray(5000).filter((l) => l === digit).length).toBe(100)
    }
  })
})

describe('learning', () => {
  const tanh = { type: 'activation', kind: 'tanh' } as const
  const dense = (units: number) => ({ type: 'dense', units }) as const
  const problems: [string, Graph, number][] = [
    ['xor', chain({ dataset: { name: 'xor', noise: 0 }, layers: [dense(8), tanh, dense(1)], loss: 'binary-cross-entropy', optimizer: { learningRate: 0.05 } }), 0.9],
    ['circles', chain({ dataset: { name: 'circles', noise: 0.03 }, layers: [dense(8), tanh, dense(1)], loss: 'binary-cross-entropy', optimizer: { learningRate: 0.05 } }), 0.95],
    ['moons', moons({ learningRate: 0.05 }), 0.95],
    ['blobs', chain({ dataset: { name: 'blobs' }, layers: [dense(3)], loss: 'cross-entropy', optimizer: { learningRate: 0.05 } }), 0.95],
    ['spirals', chain({ dataset: { name: 'spirals', noise: 0.01 }, layers: [dense(16), tanh, dense(16), tanh, dense(1)], loss: 'binary-cross-entropy', optimizer: { learningRate: 0.02 } }), 0.9],
  ]
  it.each(problems)('%s reaches its target on unseen data', (_name, graph, target) => {
    expect(run(new Session(graph), 2000).evaluate('test')!.accuracy).toBeGreaterThanOrEqual(target)
  })

  it('fits a noisy curve', () => {
    const s = new Session(chain({ dataset: { name: 'curve' }, layers: [dense(8), tanh, dense(1)], loss: 'mse', optimizer: { learningRate: 0.03 } }))
    expect(run(s, 1500).evaluate('test')!.loss).toBeLessThan(0.03)
    expect(s.evaluate('test')!.accuracy).toBeNull()
    expect(s.predict(Float64Array.of(0.5))[0]).toBeCloseTo(1, 0)
  })

  it('cannot solve circles without an activation', () => {
    const s = new Session(chain({ dataset: { name: 'circles' }, layers: [dense(8), dense(1)], loss: 'binary-cross-entropy', optimizer: {} }))
    expect(run(s, 2000).evaluate('test')!.accuracy).toBeLessThan(0.8)
  })

  it('stops safely when training blows up, and can rewind', () => {
    const s = new Session(chain({ dataset: { name: 'curve' }, layers: [dense(8), { type: 'activation' }, dense(1)], loss: 'mse', optimizer: { kind: 'sgd', learningRate: 1e6 } }))
    run(s, 500)
    expect(s.diverged).toBe(true)
    expect(s.nextPhase()).toBe(false)
    s.goTo(1)
    expect(s.diverged).toBe(false)
    s.change({ learningRate: 0.01 })
    expect(s.nextStep()).toBe(true)
  })

  it('leaves weights that do not feed the loss alone, even with weight decay', () => {
    const g = moons({ weightDecay: 0.5 })
    g.blocks.push({ id: 'spare', type: 'dense', settings: { units: 2, bias: true, init: 'random', manual: null } })
    g.wires.push({ from: { block: 'data', pin: 'x' }, to: { block: 'spare', pin: 'x' } })
    const s = new Session(g)
    const { weights } = s.network.dense.find((d) => d.block === 'spare')!
    const start = s.before.slice(weights, weights + 6)
    expect(run(s, 50).before.slice(weights, weights + 6)).toEqual(start)
  })

  it('learns MNIST', () => {
    const s = new Session(
      chain({
        dataset: { name: 'mnist', samples: 5000, batchSize: 32 },
        layers: [dense(64), { type: 'activation' }, dense(10)], loss: 'cross-entropy', optimizer: { learningRate: 0.002 },
      }), { mnist: mnist() })
    expect(s.network.parameterCount).toBe(50_890)
    const from = performance.now()
    run(s, 375)
    const took = performance.now() - from
    const { accuracy } = s.evaluate('test')!
    console.log(`MNIST: ${(accuracy! * 100).toFixed(1)}% on test data, ${(took / 375).toFixed(1)} ms per step`)
    expect(accuracy).toBeGreaterThan(0.9)
    const end = s.before
    s.goTo(300)
    s.goTo(375)
    expect(s.before).toEqual(end)
  }, 60_000)
})
