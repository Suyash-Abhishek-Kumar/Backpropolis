import type { OptimizerSettings } from '../graph/types'

/** What the weights are now, plus what the optimizer remembers between steps. */
export type Weights = { parameters: Float64Array; memory: Float64Array }

const BETA2 = 0.999
const EPSILON = 1e-8

export function emptyMemory(kind: OptimizerSettings['kind'], parameterCount: number): Float64Array {
  return new Float64Array({ sgd: 0, momentum: 1, adam: 2 }[kind] * parameterCount)
}

/**
 * One update, written to fit PyTorch's SGD and Adam exactly.
 * Returns new arrays, so the weights from before the step are still there to show.
 */
export function update(
  { parameters: p, memory }: Weights,
  gradients: Float64Array,
  ranges: [from: number, to: number][],
  settings: OptimizerSettings,
  step: number,
): Weights {
  const next = p.slice()
  const kept = memory.slice()
  const { kind, learningRate, momentum, weightDecay } = settings
  const n = p.length
  const fix1 = 1 - momentum ** (step + 1)
  const fix2 = Math.sqrt(1 - BETA2 ** (step + 1))
  for (const [from, to] of ranges) {
    for (let i = from; i < to; i++) {
      const g = gradients[i] + weightDecay * p[i]
      if (kind === 'sgd') next[i] = p[i] - learningRate * g
      else if (kind === 'momentum') {
        kept[i] = momentum * memory[i] + g
        next[i] = p[i] - learningRate * kept[i]
      } else {
        kept[i] = momentum * memory[i] + (1 - momentum) * g // what PyTorch calls beta 1
        kept[n + i] = BETA2 * memory[n + i] + (1 - BETA2) * g * g
        next[i] = p[i] - ((learningRate / fix1) * kept[i]) / (Math.sqrt(kept[n + i]) / fix2 + EPSILON)
      }
    }
  }
  return { parameters: next, memory: kept }
}
