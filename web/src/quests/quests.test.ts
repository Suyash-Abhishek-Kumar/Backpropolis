import { describe, expect, it } from 'vitest'
import { dataSeenBy } from '../editor/preview'
import { Session } from '../engine/session'
import { addBlock, connect } from '../graph/edit'
import type { Graph } from '../graph/types'
import { isMet, updateMet, type Evidence } from './check'
import { LINES, placeOf } from './layout'
import { fromProgressFile, toProgressFile } from './progress'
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
    expect(status(['first-wire', 'press-play', 'step-and-rewind'], 'weighted-sum')).toBe('coming')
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
