import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { dataSeenBy } from '../editor/preview'
import { Session } from '../engine/session'
import { parseMnist } from '../engine/datasets'
import { finalTest, layerGradients } from '../engine/trainer'
import { chain } from '../graph/build'
import { addBlock, connect } from '../graph/edit'
import type { BlockOf, Graph } from '../graph/types'
import { validate } from '../graph/validate'
import { isMet, updateMet, type Evidence } from './check'
import { Bench, stepped, type Knobs } from './bench'
import { LINES, placeOf } from './layout'
import { fromProgressFile, toProgressFile } from './progress'
import { RIGHT, shifted, softmax, START as SCORES, type Scores } from './softmax'
import { follow, gradientOf, moved, PATH, START, valueAt } from './trace'
import { CHAPTERS, pathTo, questById, QUESTS, statusOf } from './quests'

const editorQuest = (id: string) => {
  const play = questById(id)!.play!
  if (play.where !== 'editor') throw new Error('not an editor quest')
  return play
}
const allMet = (id: string, e: Evidence) => questById(id)!.play!.goals.every((g) => isMet(g.check, e))

describe('the quest map', () => {
  it('has 15 main quests and 4 side quests, all with their own id and place', () => {
    expect(QUESTS.filter((q) => !q.optional)).toHaveLength(15)
    expect(QUESTS.filter((q) => q.optional)).toHaveLength(4)
    expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length)
    const places = QUESTS.map((q) => { const p = placeOf(q.id); return `${p.x},${p.y}` })
    expect(new Set(places).size).toBe(QUESTS.length)
    expect(LINES).toHaveLength(QUESTS.reduce((n, q) => n + q.requires.length, 0))
  })

  it('can be finished: no loops, and every quest is reachable', () => {
    const done = new Set<string>()
    for (let before = -1; before !== done.size;) {
      before = done.size
      for (const q of QUESTS) if (q.requires.every((r) => done.has(r))) done.add(q.id)
    }
    expect(done.size).toBe(QUESTS.length)
  })

  it('never makes a main quest need a side quest', () => {
    for (const q of QUESTS.filter((q) => !q.optional)) {
      for (const id of pathTo(q.id)) expect(questById(id)!.optional, `${q.id} needs ${id}`).toBeFalsy()
    }
  })

  it('ends each chapter in one final quest that needs all its main quests', () => {
    CHAPTERS.forEach((_, chapter) => {
      const main = QUESTS.filter((q) => q.chapter === chapter && !q.optional)
      const final = main.filter((q) => q.final)
      expect(final).toHaveLength(1)
      const path = pathTo(final[0].id)
      for (const q of main) expect(path.has(q.id), q.id).toBe(true)
    })
  })

  it('unlocks one after another', () => {
    const status = (done: string[], id: string) => statusOf(questById(id)!, new Set(done))
    expect(status([], 'first-wire')).toBe('available')
    expect(status([], 'press-play')).toBe('locked')
    expect(status(['first-wire'], 'press-play')).toBe('available')
    expect(status(['first-wire'], 'first-wire')).toBe('complete')
    const built = QUESTS.filter((q) => q.play).map((q) => q.id)
    expect(status(built, 'copycats')).toBe('coming')
    // Every main quest can be played.
    expect(QUESTS.filter((q) => !q.optional && !q.play)).toEqual([])
  })
})

describe('First wire', () => {
  it('starts unfinished and passes once a Probe is wired to x', () => {
    const start = editorQuest('first-wire').graph()
    expect(start.blocks.map((b) => b.type)).toEqual(['dataset'])
    expect(allMet('first-wire', { graph: start })).toBe(false)
    const { graph, id } = addBlock(start, 'probe', { x: 0, y: 0 })
    expect(allMet('first-wire', { graph })).toBe(false)
    const wire = (pin: string) => (connect(graph, { from: { block: 'data', pin }, to: { block: id, pin: 'x' } }) as { graph: Graph }).graph
    expect(allMet('first-wire', { graph: wire('target') })).toBe(false)
    expect(dataSeenBy(wire('target'), id)).toBeNull()
    expect(allMet('first-wire', { graph: wire('x') })).toBe(true)

    const picture = dataSeenBy(wire('x'), id)
    if (picture?.kind !== 'plane') throw new Error('expected points')
    expect(picture.labels).toHaveLength(180)
    picture.x.forEach((v, i) => {
      const part = (v - picture.low[i % 2]) / picture.span
      expect(part).toBeGreaterThan(0)
      expect(part).toBeLessThan(1)
    })
  })
})

describe('Press play', () => {
  it.each([1, 2, 3, 4, 5, 6])('fails before training and passes after it, seed %i', (seed) => {
    const s = new Session({ ...editorQuest('press-play').graph(), seed })
    const evidence = () => ({ reached: s.reached, measurements: s.measurements })
    expect(questById('press-play')!.play!.goals.some((g) => isMet(g.check, evidence()))).toBe(false)
    while (s.step < 1500 && !allMet('press-play', evidence())) s.nextStep()
    expect(allMet('press-play', evidence())).toBe(true)
  })
})

describe('Step and rewind', () => {
  it('needs all five phases and a move back', () => {
    expect(allMet('step-and-rewind', { phases: new Set([0, 1, 2, 3]), wentBack: true })).toBe(false)
    expect(allMet('step-and-rewind', { phases: new Set([0, 1, 2, 3, 4]) })).toBe(false)
    expect(allMet('step-and-rewind', { phases: new Set([0, 1, 2, 3, 4]), wentBack: true })).toBe(true)
  })
})

describe('chapter 1, on one neuron', () => {
  const bench = new Bench()
  const start = (id: string) => (questById(id)!.play as { start: Knobs }).start
  const goal = (id: string, i: number, e: Evidence) => isMet(questById(id)!.play!.goals[i].check, e)

  it('has gradients that match small nudges', () => {
    const at: Knobs = [-0.7, 1.3, 0.4]
    bench.read(at).gradient.forEach((g, i) => {
      const moved = (by: number) => bench.read(at.map((k, j) => (j === i ? k + by : k)) as unknown as Knobs).loss
      expect((moved(1e-5) - moved(-1e-5)) / 2e-5).toBeCloseTo(g, 6)
    })
  })

  it('Weighted sum needs the bias as well as the weights', () => {
    const [w1, w2, bias] = start('weighted-sum')
    const solves = (k: Knobs) => goal('weighted-sum', 0, { accuracy: bench.read(k).accuracy })
    expect(solves([2, -2, bias])).toBe(false)
    expect(solves([w1, w2, 0])).toBe(false)
    expect(solves([2, -2, 0])).toBe(true)
  })

  it('How wrong? climbs again on the right, and its bottom inside the slider and the hint', () => {
    const from = start('how-wrong')
    const curve = bench.valley(from, 0, 6)
    const lowest = curve.reduce((a, b) => (b.loss < a.loss ? b : a))
    const near = curve.filter((c) => goal('how-wrong', 0, { lossAboveLowest: c.loss - lowest.loss }))
    expect(lowest.at).toBeGreaterThan(1)
    expect(lowest.at).toBeLessThan(3)
    expect(near.length).toBeGreaterThanOrEqual(3)
    expect(near.length).toBeLessThanOrEqual(12)
    const first = bench.read(from).loss
    expect(goal('how-wrong', 0, { lossAboveLowest: first - lowest.loss })).toBe(false)
    expect(goal('how-wrong', 1, { lossPastLowest: curve.at(-1)!.loss - lowest.loss })).toBe(true)
    // The explanation says so.
    expect(bench.read([1, from[1], from[2]]).accuracy).toBe(1)
  })

  it('Downhill: following the signs works, and the button gets there', () => {
    let knobs = start('downhill')
    for (const i of [2, 0, 1]) {
      const { gradient, loss } = bench.read(knobs)
      knobs = knobs.map((k, j) => (j === i ? k - 0.5 * Math.sign(gradient[i]) : k)) as unknown as Knobs
      expect(bench.read(knobs).loss).toBeLessThan(loss)
    }
    let presses = 0
    while (!goal('downhill', 1, { lossAfterStep: bench.read(knobs).loss }) && presses < 100) {
      knobs = stepped(knobs, bench.read(knobs).gradient, 1)
      presses++
    }
    // One press to try it, then "Repeat 10 times" once.
    expect(presses).toBeLessThanOrEqual(11)
  })
})

describe('Too much energy', () => {
  const passes = (seed: number, learningRate?: number) => {
    const graph = { ...editorQuest('too-much-energy').graph(), seed }
    graph.blocks = graph.blocks.map((b) => (b.type === 'optimizer' && learningRate ? { ...b, settings: { ...b.settings, learningRate } } : b))
    const s = new Session(graph)
    for (let i = 0; i < 600; i++) {
      if (allMet('too-much-energy', { measurements: s.measurements })) return true
      if (!s.nextStep()) return false
    }
    return false
  }
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('fails as given and passes with a lower rate, seed %i', (seed) => {
    expect(passes(seed)).toBe(false)
    expect(passes(seed, 0.1)).toBe(true)
  })
})

/** Trains until the quest is passed. Returns the step, or null if it never is. */
function solvedAt(id: string, graph: Graph, steps: number): number | null {
  const s = new Session(graph)
  while (s.step < steps && s.nextStep()) if (allMet(id, { graph, reached: s.reached, measurements: s.measurements })) return s.step
  return null
}
const SEEDS = [1, 2, 3, 4]

describe('The straight line', () => {
  const given = () => editorQuest('straight-line').graph()
  const data = (given().blocks[0] as BlockOf<'dataset'>).settings
  const optimizer = { kind: 'adam', learningRate: 0.02 } as const
  it.each(SEEDS)('needs an activation, not more neurons, seed %i', (seed) => {
    expect(solvedAt('straight-line', { ...given(), seed }, 400)).toBeNull()
    const net = (layers: Parameters<typeof chain>[0]['layers']) => chain({ seed, dataset: data, layers, loss: 'binary-cross-entropy', optimizer })
    expect(solvedAt('straight-line', net([{ type: 'dense', units: 32 }, { type: 'dense', units: 32 }, { type: 'dense', units: 1 }]), 200)).toBeNull()
    for (const kind of ['relu', 'tanh', 'sigmoid'] as const) {
      expect(solvedAt('straight-line', net([{ type: 'dense', units: 8 }, { type: 'activation', kind }, { type: 'dense', units: 1 }]), 1000), kind).not.toBeNull()
    }
  })
  it('does not count an easier dataset', () => {
    const graph = given()
    const easy = { ...graph, blocks: graph.blocks.map((b) => (b.type === 'dataset' ? { ...b, settings: { ...b.settings, name: 'groups' as const } } : b)) }
    expect(solvedAt('straight-line', easy, 300)).toBeNull()
  })
})

describe('Follow the blame', () => {
  it("agrees with the engine's own gradient", () => {
    const { network } = new Session(chain({
      dataset: { name: 'groups', normalize: false },
      layers: [{ type: 'dense', units: 2, bias: false }, { type: 'activation', kind: 'sigmoid' }, { type: 'dense', units: 1, bias: false }],
      loss: 'binary-cross-entropy', optimizer: {},
    }))
    const p = Float64Array.from([...START.first.flat(), ...START.second])
    const pass = network.forward(p, Float64Array.from(START.x), 1)
    const { loss, blame } = network.loss(pass.outputs.get(network.prediction)!, Float64Array.of(START.answer))
    expect(follow(START).loss).toBeCloseTo(loss, 10)
    expect(gradientOf(START)).toBeCloseTo(network.backward(p, pass, blame).gradients[0], 10)
  })
  it('shows different numbers at every stop, and predicts a small move well', () => {
    const all = ([...PATH, 'x1', 'slope1', 'second1', 'first00', 'first01', 'first10', 'first11'] as const).map((s) => valueAt(START, s).toFixed(2))
    expect(new Set(all).size).toBe(all.length)
    for (const by of [-0.1, 0.1]) {
      const change = follow(moved(START, by)).loss - follow(START).loss
      expect(Math.sign(change)).toBe(Math.sign(by))
      expect(change / (gradientOf(START) * by)).toBeGreaterThan(0.85)
      expect(change / (gradientOf(START) * by)).toBeLessThan(1.15)
    }
  })
})

describe('The silent layers', () => {
  const given = (seed: number, kind: 'sigmoid' | 'relu' | 'tanh'): Graph => {
    const g = editorQuest('silent-layers').graph()
    return { ...g, seed, blocks: g.blocks.map((b) => (b.type === 'activation' ? { ...b, settings: { kind } } : b)) }
  }
  it.each(SEEDS)('is stuck with sigmoids and learns without them, seed %i', (seed) => {
    expect(solvedAt('silent-layers', given(seed, 'sigmoid'), 1000)).toBeNull()
    for (const kind of ['relu', 'tanh'] as const) expect(solvedAt('silent-layers', given(seed, kind), 1500), kind).not.toBeNull()
  })
  it('shows it in the gradients', () => {
    const firstToLast = (kind: 'sigmoid' | 'relu') => {
      const sizes = layerGradients(new Session(given(1, kind)))
      expect(sizes).toHaveLength(5)
      return sizes[0].size / sizes[4].size
    }
    expect(firstToLast('sigmoid')).toBeLessThan(0.01)
    expect(firstToLast('relu')).toBeGreaterThan(0.1)
  })
})

describe('The spiral', () => {
  const start = editorQuest('spiral').graph()
  const data = (start.blocks[0] as BlockOf<'dataset'>).settings
  const net = (seed: number, ...units: number[]) => chain({
    seed, dataset: data, loss: 'binary-cross-entropy', optimizer: {},
    layers: [...units.flatMap((n) => [{ type: 'dense', units: n } as const, { type: 'activation' } as const]), { type: 'dense', units: 1 }],
  })
  it('starts with only the data', () => {
    expect(start.blocks.map((b) => b.type)).toEqual(['dataset'])
    expect(validate(start).ok).toBe(false)
  })
  it.each(SEEDS)('passes with the last hint, but not with one small layer, seed %i', (seed) => {
    expect(solvedAt('spiral', net(seed, 16, 16), 800)).not.toBeNull()
    expect(solvedAt('spiral', net(seed, 8), 1000)).toBeNull()
  })
})

describe('Hold some back', () => {
  it('gets everything right in training, and is best on unseen examples well before that', () => {
    const { goals } = questById('hold-some-back')!.play!
    const s = new Session(editorQuest('hold-some-back').graph())
    expect([s.data.train.count, s.data.validation.count]).toEqual([60, 120])
    const met = (i: number, stoppedAt?: number) => isMet(goals[i].check, { measurements: s.measurements, stoppedAt })
    while (!met(0) && s.step < 600) {
      // Pausing early is not enough: nobody can know yet that it was the best moment.
      if (s.step === 90) expect(met(1, 90)).toBe(false)
      s.nextStep()
    }
    expect(met(0)).toBe(true)
    const good = Array.from({ length: s.step + 1 }, (_, i) => i).filter((i) => met(1, i))
    expect(good.length).toBeGreaterThan(s.step / 10)
    expect(good.length).toBeLessThan(s.step / 2)
    expect(good).toContain(90)
    expect(met(1, 0)).toBe(false)
    expect(met(1, s.step)).toBe(false)
  })
})

describe('The memorizer', () => {
  const given = editorQuest('memorizer').graph()
  const data = (given.blocks[0] as BlockOf<'dataset'>).settings
  const net = (units: number, drop: number, weightDecay = 0) => chain({
    seed: given.seed, dataset: data, loss: 'binary-cross-entropy', optimizer: { learningRate: 0.01, weightDecay },
    layers: [
      ...[0, 1].flatMap(() => [
        { type: 'dense', units } as const, { type: 'activation', kind: 'relu' } as const,
        ...(drop ? [{ type: 'dropout', rate: drop } as const] : []),
      ]),
      { type: 'dense', units: 1 },
    ],
  })
  it('fails as given', () => expect(solvedAt('memorizer', given, 1500)).toBeNull())
  it.each([
    ['fewer units', net(8, 0)], ['weight decay', net(64, 0, 0.01)], ['a lot of dropout', net(64, 0.5)], ['the default dropout', net(64, 0.2)],
  ])('passes with %s', (_, graph) => expect(solvedAt('memorizer', graph, 1050)).not.toBeNull())
})

describe('Many answers', () => {
  it('can be solved with the hints', () => {
    expect(softmax(SCORES).shares.reduce((a, b) => a + b)).toBeCloseTo(1, 12)
    expect(softmax(SCORES).shares[RIGHT]).toBeLessThan(0.3)
    const sure: Scores = [5, SCORES[1], SCORES[2]]
    expect(allMet('many-answers', { sureOfRight: softmax(sure).shares[RIGHT], shiftedScores: true })).toBe(true)
    expect(shifted(sure, [4, SCORES[1] - 1, SCORES[2] - 1])).toBe(true)
    expect(shifted(sure, sure)).toBe(false)
    expect(shifted(sure, [4, SCORES[1] - 1, SCORES[2]])).toBe(false)
  })
})

describe('Read the digits', () => {
  it('passes with the last hint, and the final test shows real mistakes', () => {
    const { goals, graph: start } = editorQuest('read-the-digits')
    const dataset = (start().blocks[0] as BlockOf<'dataset'>).settings
    const graph = chain({
      seed: 1, dataset, loss: 'cross-entropy', optimizer: { learningRate: 0.003 },
      layers: [{ type: 'dense', units: 64 }, { type: 'activation', kind: 'relu' }, { type: 'dense', units: 10 }],
    })
    const mnist = parseMnist(gunzipSync(readFileSync(new URL('../../public/data/mnist-6000.bin', import.meta.url))))
    const s = new Session(graph, { mnist })
    expect(isMet(goals[1].check, { testAccuracy: finalTest(s)!.accuracy })).toBe(false)
    while (s.step < 400) s.nextStep()
    expect(isMet(goals[0].check, { graph, measurements: s.measurements })).toBe(true)
    const { accuracy, mistakes } = finalTest(s)!
    expect(isMet(goals[1].check, { testAccuracy: accuracy })).toBe(true)
    expect(mistakes).toHaveLength(8)
    for (const m of mistakes) {
      expect(m.guess).not.toBe(m.answer)
      expect(m.pixels).toHaveLength(784)
      expect(Math.min(...m.pixels)).toBeGreaterThan(-1e-9)
      expect(Math.max(...m.pixels)).toBeLessThan(1 + 1e-9)
    }
  }, 20_000)
})

describe('progress', () => {
  it('keeps goals that were met before', () => {
    const { goals } = questById('step-and-rewind')!.play!
    const once = updateMet(goals, [false, false], { wentBack: true })
    expect(once).toEqual([false, true])
    expect(updateMet(goals, once, {})).toBe(once)
  })

  it('survives a trip through a file, and refuses other files', () => {
    const done = new Set(['first-wire', 'press-play'])
    expect(fromProgressFile(toProgressFile(done))).toEqual(done)
    expect(fromProgressFile('{"kind":"backpropolis-progress","version":1,"completed":["first-wire","nonsense",3]}')).toEqual(new Set(['first-wire']))
    expect(() => fromProgressFile('hello')).toThrow('not valid JSON')
    expect(() => fromProgressFile('{"blocks":[],"wires":[]}')).toThrow('not saved progress')
    expect(() => fromProgressFile('{"kind":"backpropolis-progress","version":99,"completed":[]}')).toThrow('newer version')
  })
})

it('shows a map that matches the accuracy beside it, even while training blows up', () => {
  const s = new Session(editorQuest('too-much-energy').graph())
  const { mean, spread, validation } = s.data
  const raw = validation.x.map((v, i) => v * spread[i % mean.length] + mean[i % mean.length])
  const seen: number[] = []
  while (s.step < 100 && s.nextStep()) {
    const right = s.predict(raw).reduce((n, guess, i) => n + Number((guess > 0.5) === (validation.y[i] > 0.5)), 0)
    expect(s.measured.step).toBe(s.step)
    expect(s.measured.validation!.accuracy).toBeCloseTo(right / validation.count)
    seen.push(right / validation.count)
  }
  // It really does flip between good and bad guesses.
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.5)
})
