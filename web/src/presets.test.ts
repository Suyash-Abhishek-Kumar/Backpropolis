import { describe, expect, it } from 'vitest'
import { Session } from './engine/session'
import { isSolved, PRESETS } from './presets'

describe('every preset on the page can be solved', () => {
  it.each(PRESETS.map((p) => [p.title, p] as const))('%s', (_title, preset) => {
    const solved = (seed: number) => {
      const s = new Session(preset.graph(seed))
      while (s.step < 4000 && !isSolved(s)) s.nextStep()
      return isSolved(s)
    }
    expect(solved(preset.firstSeed), 'the start people see first').toBe(true)
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(solved).length).toBeGreaterThanOrEqual(8)
  })
})
