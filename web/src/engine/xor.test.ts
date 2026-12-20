import { describe, expect, it } from 'vitest'
import { forward, initParams, isSolved, lossOf, SAMPLES, sampleIndex, Session, trace } from './xor'

describe('gradients', () => {
  it('match a numerical estimate for every weight', () => {
    const nudge = 1e-5
    for (let seed = 1; seed <= 10; seed++) {
      const p = initParams(seed)
      for (const s of SAMPLES) {
        const { grads } = trace(p, s.x, s.target)
        p.forEach((_, i) => {
          const up = p.slice()
          const down = p.slice()
          up[i] += nudge
          down[i] -= nudge
          const slope =
            (lossOf(forward(up, s.x).outSum, s.target) - lossOf(forward(down, s.x).outSum, s.target)) / (2 * nudge)
          expect(grads[i]).toBeCloseTo(slope, 7)
        })
      }
    }
  })
})

describe('training', () => {
  it('shows all four examples in every group of four steps', () => {
    for (let group = 0; group < 20; group++) {
      const seen = [0, 1, 2, 3].map((i) => sampleIndex(3, group * 4 + i))
      expect(seen.sort()).toEqual([0, 1, 2, 3])
    }
  })

  it('solves XOR from nearly every starting point', () => {
    const steps: (number | string)[] = []
    for (let seed = 1; seed <= 50; seed++) {
      const s = new Session(seed)
      while (!isSolved(s.before) && s.step < 5000) s.nextStep()
      steps.push(isSolved(s.before) ? s.step : 'stuck')
    }
    expect(steps[0]).not.toBe('stuck')
    expect(steps.filter((s) => s !== 'stuck').length).toBeGreaterThanOrEqual(45)
  })
})

describe('rewind', () => {
  it('replays to exactly the same weights and keeps the future', () => {
    const s = new Session(1)
    for (let i = 0; i < 100; i++) s.nextStep()
    const end = s.before.slice()
    s.goTo(50)
    for (let i = 0; i < 50; i++) s.nextStep()
    expect(s.before).toEqual(end)
    s.goTo(50)
    s.nextStep()
    expect(s.history.length).toBe(101)
  })

  it('drops the old future when the learning rate changes', () => {
    const s = new Session(1)
    for (let i = 0; i < 100; i++) s.nextStep()
    s.goTo(50)
    s.learningRate = 0.1
    s.nextStep()
    expect(s.history.length).toBe(52)
    expect(s.losses.length).toBe(52)
    expect(s.rates.length).toBe(51)
  })

  it('steps back one phase at a time', () => {
    const s = new Session(1)
    s.nextStep()
    s.previousPhase()
    expect([s.step, s.phase]).toEqual([0, 4])
    expect(s.current).toEqual(s.history[1])
    for (let i = 0; i < 10; i++) s.previousPhase()
    expect([s.step, s.phase]).toEqual([0, 0])
  })
})
