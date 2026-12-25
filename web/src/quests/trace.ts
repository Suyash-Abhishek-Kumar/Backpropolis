// The numbers behind "Follow the blame": two inputs, two sigmoid neurons, one
// guess, and no biases, so every number fits in the picture.

export type Trace = {
  x: readonly [number, number]
  /** `first[j][i]` goes from input i to hidden neuron j. */
  first: readonly [readonly [number, number], readonly [number, number]]
  second: readonly [number, number]
  answer: number
}

export const START: Trace = {
  x: [1.5, -0.5],
  first: [[0.8, -0.6], [-0.4, 1.2]],
  second: [2, -1.5],
  answer: 0,
}

const sigmoid = (v: number) => 1 / (1 + Math.exp(-v))

export function follow({ x, first, second, answer }: Trace) {
  const hidden = first.map((w) => sigmoid(w[0] * x[0] + w[1] * x[1]))
  /** How much each neuron's output moves when its total does. */
  const slope = hidden.map((h) => h * (1 - h))
  const guess = sigmoid(second[0] * hidden[0] + second[1] * hidden[1])
  const loss = -Math.log(answer ? guess : 1 - guess)
  return { hidden, slope, guess, loss, off: guess - answer }
}

/** The same network with the marked weight, x1 to h1, moved. */
export const moved = (t: Trace, by: number): Trace => ({ ...t, first: [[t.first[0][0] + by, t.first[0][1]], t.first[1]] })

/** What a student can click, and in which order the blame passes them. */
export type Stop = 'off' | `second${0 | 1}` | `slope${0 | 1}` | `x${0 | 1}` | `first${0 | 1}${0 | 1}`
export const PATH: readonly Stop[] = ['off', 'second0', 'slope0', 'x0']

export function valueAt(t: Trace, stop: Stop): number {
  const f = follow(t)
  if (stop === 'off') return f.off
  const i = Number(stop.at(-1))
  if (stop.startsWith('second')) return t.second[i]
  if (stop.startsWith('slope')) return f.slope[i]
  if (stop.startsWith('x')) return t.x[i]
  return t.first[Number(stop.at(-2))][i]
}

/** The marked weight's gradient: everything on the path, multiplied. */
export const gradientOf = (t: Trace) => PATH.reduce((product, stop) => product * valueAt(t, stop), 1)
