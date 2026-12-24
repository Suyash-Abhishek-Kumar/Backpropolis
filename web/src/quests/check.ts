// Decides whether a quest's goals are met. Goals look at results, never at one
// exact network, so any solution that works counts.
import type { Measurement } from '../engine/session'
import type { BlockType, Graph } from '../graph/types'

export type Check =
  | { kind: 'has-block'; type: BlockType }
  | { kind: 'wired'; from: BlockType; pin: string; to: BlockType }
  | { kind: 'steps'; atLeast: number }
  /** Training loss, compared with the loss before the first step. */
  | { kind: 'loss-fell-to'; fraction: number }
  | { kind: 'unseen-accuracy'; atLeast: number }
  | { kind: 'phases-visited'; count: number }
  | { kind: 'went-back' }

export type Goal = { text: string; check: Check }

/** What the student has done so far, in whichever screen the quest uses. */
export type Evidence = {
  graph?: Graph
  /** The furthest step trained to. */
  reached?: number
  measurements?: readonly Measurement[]
  phases?: ReadonlySet<number>
  wentBack?: boolean
}

export function isMet(check: Check, e: Evidence): boolean {
  switch (check.kind) {
    case 'has-block':
      return !!e.graph?.blocks.some((b) => b.type === check.type)
    case 'wired': {
      const type = (id: string) => e.graph?.blocks.find((b) => b.id === id)?.type
      return !!e.graph?.wires.some((w) => type(w.from.block) === check.from && w.from.pin === check.pin && type(w.to.block) === check.to)
    }
    case 'steps':
      return (e.reached ?? 0) >= check.atLeast
    case 'loss-fell-to': {
      const list = e.measurements ?? []
      return list.some((m) => m.step > 0 && m.train.loss <= list[0].train.loss * check.fraction)
    }
    case 'unseen-accuracy':
      return !!e.measurements?.some((m) => m.step > 0 && (m.validation?.accuracy ?? 0) >= check.atLeast)
    case 'phases-visited':
      return (e.phases?.size ?? 0) >= check.count
    case 'went-back':
      return !!e.wentBack
  }
}

/**
 * Adds newly met goals to the ones met before. A goal stays met, so tidying up
 * or experimenting afterwards never takes a tick away.
 */
export function updateMet(goals: readonly Goal[], met: readonly boolean[], evidence: Evidence): readonly boolean[] {
  const next = goals.map((g, i) => !!met[i] || isMet(g.check, evidence))
  return next.length === met.length && next.every((v, i) => v === met[i]) ? met : next
}
