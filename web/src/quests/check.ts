// Decides whether a quest's goals are met. Goals look at results, never at one
// exact network, so any solution that works counts.
import type { Measurement } from '../engine/session'
import type { BlockType, DatasetName, Graph } from '../graph/types'

export type Check =
  | { kind: 'has-block'; type: BlockType }
  | { kind: 'wired'; from: BlockType; pin: string; to: BlockType }
  | { kind: 'steps'; atLeast: number }
  /** Training loss, compared with the loss before the first step. */
  | { kind: 'loss-fell-to'; fraction: number }
  /** With `on`, only results on a fair number of examples from that dataset count. */
  | { kind: 'unseen-accuracy'; atLeast: number; on?: DatasetName }
  /** The latest steps, all of them, so a lucky moment while jumping around doesn't pass. */
  | { kind: 'unseen-accuracy-holds'; atLeast: number; steps: number }
  | { kind: 'training-accuracy'; atLeast: number }
  /** Rewound to about where the unseen loss was lowest, after watching it climb to `climbed` times that. */
  | { kind: 'stopped-at-best'; within: number; climbed: number }
  /** Still good on unseen examples after this many steps, and not just on the way there. */
  | { kind: 'unseen-loss-after'; steps: number; below: number }
  | { kind: 'test-accuracy'; atLeast: number }
  // Sharing out probabilities:
  | { kind: 'sure-of-right'; atLeast: number }
  | { kind: 'shifted-scores' }
  /** At least `count` neurons after the first Activation react to a fair share of the examples. */
  | { kind: 'neurons-awake'; count: number }
  // Rolling downhill:
  | { kind: 'rolled-within'; distance: number }
  | { kind: 'rolled-past'; by: number }
  // On the one-neuron bench:
  | { kind: 'accuracy'; atLeast: number }
  | { kind: 'loss-near-lowest'; within: number }
  /** Beyond the best value, where the loss climbs again. */
  | { kind: 'loss-past-lowest'; by: number }
  | { kind: 'knobs-lowered-loss'; count: number }
  | { kind: 'stepped-below'; loss: number }
  // Following the blame:
  | { kind: 'blame-traced' }
  | { kind: 'lowered-with-gradient' }
  | { kind: 'phases-visited'; count: number }
  | { kind: 'went-back' }

export type Goal = {
  text: string
  check: Check
  /** What reaching it showed. Appears under the goal once it is met. */
  showed?: string
}

/** What the student has done so far, in whichever screen the quest uses. */
export type Evidence = {
  graph?: Graph
  /** The furthest step trained to. */
  reached?: number
  measurements?: readonly Measurement[]
  /** The step the student paused or rewound to. */
  stoppedAt?: number
  testAccuracy?: number
  sureOfRight?: number
  shiftedScores?: boolean
  /** For each neuron, the share of examples it reacts to. */
  awake?: readonly number[]
  /** How far from the lowest point the roll ended. */
  rolledTo?: number
  rolledPast?: number
  phases?: ReadonlySet<number>
  wentBack?: boolean
  accuracy?: number
  lossAboveLowest?: number
  /** The same, but only when the knob is beyond its best value. */
  lossPastLowest?: number
  /** How many different knobs have lowered the loss, moved by hand. */
  knobsLowered?: number
  /** The loss after a step along the gradients. */
  lossAfterStep?: number
  blameTraced?: boolean
  loweredWithGradient?: boolean
}

const AWAKE = 0.05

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
      return (!check.on || trainsOn(e.graph, check.on)) && !!e.measurements?.some((m) => m.step > 0 && (m.validation?.accuracy ?? 0) >= check.atLeast)
    case 'unseen-accuracy-holds': {
      const list = e.measurements ?? []
      const slip = list.findLastIndex((m) => m.step === 0 || !((m.validation?.accuracy ?? 0) >= check.atLeast))
      return slip + 1 < list.length && list.at(-1)!.step - list[slip + 1].step >= check.steps
    }
    case 'accuracy':
      return (e.accuracy ?? 0) >= check.atLeast
    case 'loss-near-lowest':
      return (e.lossAboveLowest ?? Infinity) <= check.within
    case 'loss-past-lowest':
      return (e.lossPastLowest ?? 0) >= check.by
    case 'training-accuracy':
      return !!e.measurements?.some((m) => m.step > 0 && (m.train.accuracy ?? 0) >= check.atLeast)
    case 'stopped-at-best': {
      const seen = (e.measurements ?? []).flatMap((m) => (m.validation ? [{ step: m.step, loss: m.validation.loss }] : []))
      const here = seen.findLast((m) => m.step <= (e.stoppedAt ?? -1))
      if (!here) return false
      const lowest = Math.min(...seen.map((m) => m.loss))
      return here.loss <= lowest * check.within && seen.some((m) => m.step > here.step && m.loss >= lowest * check.climbed)
    }
    case 'unseen-loss-after': {
      const last = e.measurements?.at(-1)
      return !!last?.validation && last.step >= check.steps && last.validation.loss < check.below
    }
    case 'test-accuracy':
      return (e.testAccuracy ?? 0) >= check.atLeast
    case 'sure-of-right':
      return (e.sureOfRight ?? 0) >= check.atLeast
    case 'shifted-scores':
      return !!e.shiftedScores
    case 'neurons-awake':
      return (e.awake ?? []).filter((share) => share >= AWAKE).length >= check.count
    case 'rolled-within':
      return (e.rolledTo ?? Infinity) <= check.distance
    case 'rolled-past':
      return (e.rolledPast ?? 0) >= check.by
    case 'knobs-lowered-loss':
      return (e.knobsLowered ?? 0) >= check.count
    case 'stepped-below':
      return (e.lossAfterStep ?? Infinity) < check.loss
    case 'blame-traced':
      return !!e.blameTraced
    case 'lowered-with-gradient':
      return !!e.loweredWithGradient
    case 'phases-visited':
      return (e.phases?.size ?? 0) >= check.count
    case 'went-back':
      return !!e.wentBack
  }
}

/** A handful of held-back examples could all be right by luck. */
function trainsOn(graph: Graph | undefined, name: DatasetName): boolean {
  const data = graph?.blocks.find((b) => b.type === 'dataset')
  return data?.type === 'dataset' && data.settings.name === name && data.settings.samples * data.settings.validation >= 40
}

/**
 * Adds newly met goals to the ones met before. A goal stays met, so tidying up
 * or experimenting afterwards never takes a tick away.
 */
export function updateMet(goals: readonly Goal[], met: readonly boolean[], evidence: Evidence): readonly boolean[] {
  const next = goals.map((g, i) => !!met[i] || isMet(g.check, evidence))
  return next.length === met.length && next.every((v, i) => v === met[i]) ? met : next
}
