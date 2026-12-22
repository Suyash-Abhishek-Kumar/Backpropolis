/**
 * Seeded random numbers. The same key always gives the same numbers, so a
 * replayed step shuffles the data and drops neurons exactly as it did before.
 */
export function random(...key: (number | string)[]): () => number {
  let a = 0x9e3779b9
  for (const part of key) {
    for (const c of `${part}|`) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193)
    a ^= a >>> 15
  }
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Bell-curve numbers with mean 0 and spread 1. */
export function normal(next: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
}

export function shuffled(count: number, next: () => number): Int32Array {
  const order = Int32Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}
