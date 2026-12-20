// The whole XOR network: 2 inputs -> 3 tanh neurons -> 1 output.
// No React in here, so the maths can be read and tested on its own.

export const HIDDEN = 3
export const PARAM_COUNT = HIDDEN * 3 + HIDDEN + 1 // 13

export const SAMPLES = [
  { x: [0, 0], target: 0 },
  { x: [0, 1], target: 1 },
  { x: [1, 0], target: 1 },
  { x: [1, 1], target: 0 },
] as const

export type Params = Float64Array

// Where each weight lives in the flat parameter list.
export const at = {
  hiddenWeight: (input: number, hidden: number) => hidden * 3 + input,
  hiddenBias: (hidden: number) => hidden * 3 + 2,
  outWeight: (hidden: number) => HIDDEN * 3 + hidden,
  outBias: HIDDEN * 4,
}

/** Seeded random numbers, so every run can be repeated exactly. */
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function initParams(seed: number): Params {
  const next = random(seed)
  return Float64Array.from({ length: PARAM_COUNT }, () => next() * 2 - 1)
}

/** Which example a step uses. Each group of 4 steps sees all 4, shuffled. */
export function sampleIndex(seed: number, step: number): number {
  const next = random(seed * 7919 + Math.floor(step / 4) + 1)
  const order = [0, 1, 2, 3]
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order[step % 4]
}

export function forward(p: Params, x: readonly number[]) {
  const hiddenSum: number[] = []
  const hidden: number[] = []
  let outSum = p[at.outBias]
  for (let h = 0; h < HIDDEN; h++) {
    const sum = x[0] * p[at.hiddenWeight(0, h)] + x[1] * p[at.hiddenWeight(1, h)] + p[at.hiddenBias(h)]
    hiddenSum.push(sum)
    hidden.push(Math.tanh(sum))
    outSum += hidden[h] * p[at.outWeight(h)]
  }
  return { hiddenSum, hidden, outSum, guess: 1 / (1 + Math.exp(-outSum)) }
}

/** Binary cross-entropy from the raw score, written so it can't overflow. */
export function lossOf(outSum: number, target: number): number {
  return Math.max(outSum, 0) - outSum * target + Math.log1p(Math.exp(-Math.abs(outSum)))
}

/** Everything that happens for one example, forward and backward. */
export function trace(p: Params, x: readonly number[], target: number) {
  const f = forward(p, x)
  const grads = new Float64Array(PARAM_COUNT)

  // Backward: start at the output and pass the blame back along the wires.
  const outBlame = f.guess - target
  grads[at.outBias] = outBlame
  const hiddenBlame: number[] = []
  for (let h = 0; h < HIDDEN; h++) {
    grads[at.outWeight(h)] = outBlame * f.hidden[h]
    const slope = 1 - f.hidden[h] ** 2 // how much tanh lets through here
    const blame = outBlame * p[at.outWeight(h)] * slope
    hiddenBlame.push(blame)
    grads[at.hiddenWeight(0, h)] = blame * x[0]
    grads[at.hiddenWeight(1, h)] = blame * x[1]
    grads[at.hiddenBias(h)] = blame
  }
  return { ...f, x, target, loss: lossOf(f.outSum, target), outBlame, hiddenBlame, grads }
}
export type Trace = ReturnType<typeof trace>

export function meanLoss(p: Params): number {
  return SAMPLES.reduce((s, e) => s + lossOf(forward(p, e.x).outSum, e.target), 0) / SAMPLES.length
}

/** Solved when all four guesses are clearly right. */
export function isSolved(p: Params): boolean {
  return SAMPLES.every((e) => Math.abs(forward(p, e.x).guess - e.target) < 0.1)
}

export const PHASES = ['Example', 'Forward', 'Loss', 'Backward', 'Update'] as const
const UPDATE = PHASES.length - 1

/**
 * A training run you can move through in both directions.
 * This network is tiny, so the weights of every step are kept.
 */
export class Session {
  step = 0
  phase = 0
  // Above about 0.4, learning from one example at a time gets so jumpy that
  // some networks collapse to zero and never recover.
  learningRate = 0.2
  readonly history: Params[]
  readonly losses: number[]
  readonly rates: number[] = []
  readonly seed: number

  constructor(seed: number) {
    this.seed = seed
    const p = initParams(seed)
    this.history = [p]
    this.losses = [meanLoss(p)]
  }

  /** Weights before this step's update. */
  get before(): Params {
    return this.history[this.step]
  }
  /** Weights as they are now, including the update if it has happened. */
  get current(): Params {
    return this.phase === UPDATE ? this.history[this.step + 1] : this.before
  }
  get trace(): Trace {
    const s = SAMPLES[sampleIndex(this.seed, this.step)]
    return trace(this.before, s.x, s.target)
  }

  nextPhase() {
    if (this.phase === UPDATE) {
      this.step++
      this.phase = 0
      return
    }
    this.phase++
    if (this.phase === UPDATE) this.applyUpdate()
  }

  previousPhase() {
    if (this.phase > 0) this.phase--
    else if (this.step > 0) {
      this.step--
      this.phase = UPDATE
    }
  }

  /** Finish this step and stop at the start of the next one. */
  nextStep() {
    const from = this.step
    while (this.step === from) this.nextPhase()
  }

  goTo(step: number) {
    this.step = Math.max(0, Math.min(step, this.history.length - 1))
    this.phase = 0
  }

  private applyUpdate() {
    const { grads } = this.trace
    const next = this.before.map((w, i) => w - this.learningRate * grads[i])
    const known = this.history[this.step + 1]
    // Replaying gives the same weights, so the recorded future still holds.
    if (known && next.every((w, i) => w === known[i])) return
    // Something changed (the learning rate), so the old future is wrong.
    this.history.length = this.step + 1
    this.losses.length = this.step + 1
    this.rates.length = this.step
    this.history.push(next)
    this.losses.push(meanLoss(next))
    this.rates.push(this.learningRate)
  }
}
