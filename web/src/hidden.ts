// The hidden layers of a small network built on the step-through page.
import type { ActivationSettings } from './graph/types'

export type Hidden = { units: number; bend: ActivationSettings['kind'] | 'none' }

/** Kept small so every neuron and wire can be drawn and followed. */
export const MAX_LAYERS = 3
export const MAX_UNITS = 8
export const BENDS: Record<Hidden['bend'], string> = {
  tanh: 'Tanh', relu: 'ReLU', sigmoid: 'Sigmoid', step: 'Step', none: 'No activation',
}

export const sameHidden = (a: readonly Hidden[], b: readonly Hidden[]) =>
  a.length === b.length && a.every((l, i) => l.units === b[i].units && l.bend === b[i].bend)

const SAVED = 'backpropolis.neurons'
export type Saved = { problem: string; hidden: Hidden[] }

/** Null unless the text is a network this page can show. */
export function readSaved(text: string | null): Saved | null {
  try {
    const d = JSON.parse(text ?? '') as Partial<Saved> | null
    if (typeof d?.problem !== 'string' || !Array.isArray(d.hidden) || d.hidden.length > MAX_LAYERS) return null
    const ok = d.hidden.every((l) => Number.isInteger(l?.units) && l.units >= 1 && l.units <= MAX_UNITS && Object.hasOwn(BENDS, l.bend))
    return ok ? { problem: d.problem, hidden: d.hidden.map(({ units, bend }) => ({ units, bend })) } : null
  } catch {
    return null
  }
}

export function loadHidden(): Saved | null {
  try {
    return readSaved(localStorage.getItem(SAVED))
  } catch {
    return null
  }
}

export function saveHidden(saved: Saved) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(saved))
  } catch {
    // Storage can be full or switched off; the network lasts until the page closes.
  }
}
