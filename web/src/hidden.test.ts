import { describe, expect, it } from 'vitest'
import { Session } from './engine/session'
import { BENDS, MAX_LAYERS, MAX_UNITS, readSaved, type Hidden } from './hidden'
import { layersOf } from './layers'
import { PRESETS } from './presets'

const bends = Object.keys(BENDS) as Hidden['bend'][]
const SHAPES: Hidden[][] = [
  [],
  ...bends.map((bend) => [{ units: 1, bend }]),
  bends.slice(0, MAX_LAYERS).map((bend) => ({ units: MAX_UNITS, bend })),
  [{ units: 2, bend: 'none' }, { units: 3, bend: 'step' }],
]

describe('networks built on the step-through page', () => {
  it.each(PRESETS.map((p) => [p.title, p] as const))('all shapes can be drawn and trained on %s', (_title, preset) => {
    for (const hidden of SHAPES) {
      const s = new Session(preset.graph(1, hidden))
      for (let i = 0; i < 12; i++) s.nextPhase()
      const layers = layersOf(s)
      expect(layers.map((l) => l.layout.units)).toEqual([...hidden.map((l) => l.units), 1])
      expect(layers.map((l) => l.bend ?? 'none')).toEqual([...hidden.map((l) => l.bend), 'sigmoid'])
      for (const l of layers) expect([...l.values, ...l.blame, ...l.valueBlame].every(Number.isFinite)).toBe(true)
      expect(s.reached).toBeGreaterThan(1)
    }
  })
})

describe('the saved network', () => {
  it('comes back as it was, and anything else is ignored', () => {
    const saved = { problem: 'moons', hidden: SHAPES.at(-1)! }
    expect(readSaved(JSON.stringify(saved))).toEqual(saved)
    const layer = (l: unknown) => JSON.stringify({ problem: 'xor', hidden: [l] })
    for (const bad of [null, '', 'null', '{}', layer(null), layer({ units: 99, bend: 'tanh' }), layer({ units: 2, bend: 'toString' }),
      JSON.stringify({ problem: 'xor', hidden: Array(MAX_LAYERS + 1).fill({ units: 1, bend: 'tanh' }) })]) {
      expect(readSaved(bad), String(bad)).toBeNull()
    }
  })
})
