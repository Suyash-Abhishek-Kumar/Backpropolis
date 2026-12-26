import { describe, expect, it } from 'vitest'
import { strongest } from '../format'
import { validate } from '../graph/validate'
import { turns } from './pulses'
import { STARTERS } from './starters'

describe('the turns pulses take', () => {
  const g = STARTERS.find((s) => s.id === 'xor-by-hand')!.graph()
  const t = turns(g, validate(g).order)

  it('goes to the loss one wire at a time, then back', () => {
    // data, dense, step, dense, step, loss: five wires there, five back.
    expect(t.count).toBe(10)
    const path = ['dense-1.x', 'activation-2.x', 'dense-3.x', 'activation-4.x', 'loss.prediction']
      .map((to) => Object.keys(t.forward).find((id) => id.endsWith(`>${to}`))!)
    expect(path.map((id) => t.forward[id])).toEqual([0, 1, 2, 3, 4])
    expect(path.map((id) => t.back[id])).toEqual([9, 8, 7, 6, 5])
  })

  it('brings the answers to the loss together with the prediction', () => {
    expect(t.forward[Object.keys(t.forward).find((id) => id.endsWith('>loss.target'))!]).toBe(4)
  })

  it('always leaves room for every wire', () => {
    for (const s of STARTERS) {
      const graph = s.graph()
      const { count, forward, back } = turns(graph, validate(graph).order)
      for (const turn of [...Object.values(forward), ...Object.values(back)]) expect(turn).toBeLessThan(count)
    }
  })
})

describe('strongest', () => {
  it('keeps short lists, and the largest of each group in long ones', () => {
    expect(strongest([1, -2], 4)).toEqual([1, -2])
    expect(strongest([1, -5, 2, 0, 0, 3], 3)).toEqual([-5, 2, 3])
    expect(strongest(new Float64Array(784).fill(-1), 48)).toEqual(new Array(48).fill(-1))
  })
})
