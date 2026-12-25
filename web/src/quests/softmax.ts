// The numbers behind "Many answers".
export type Scores = readonly [number, number, number]
export const ANIMALS = ['cat', 'dog', 'bird'] as const
/** The picture shows a cat, but the network favours the dog. */
export const RIGHT = 0
export const START: Scores = [0.5, 2, 1]

export function softmax(scores: Scores) {
  const powers = scores.map(Math.exp)
  const total = powers.reduce((a, b) => a + b, 0)
  return { powers, total, shares: powers.map((p) => p / total) }
}

/** Every score has moved, yet every probability is where it was. */
export function shifted(from: Scores, to: Scores): boolean {
  const before = softmax(from).shares, after = softmax(to).shares
  return from.every((s, i) => Math.abs(to[i] - s) >= 0.45 && Math.abs(after[i] - before[i]) < 0.005)
}
