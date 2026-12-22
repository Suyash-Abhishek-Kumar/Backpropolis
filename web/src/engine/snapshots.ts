import type { Weights } from './optimizer'

/**
 * Saved weights to rewind to. When memory runs out, old snapshots are thinned
 * first, so going back a little stays quick and going back far replays more.
 */
export class Snapshots {
  private saved: { step: number; weights: Weights }[] = []
  private bytes = 0

  constructor(private readonly budget: number) {}

  get count() {
    return this.saved.length
  }

  add(step: number, weights: Weights) {
    const last = this.saved.at(-1)
    if (last && last.step >= step) return
    this.saved.push({ step, weights })
    this.bytes += size(weights)
    while (this.bytes > this.budget && this.saved.length > 3) this.thin(step)
  }

  /** The latest snapshot at or before this step. Step 0 is always kept. */
  before(step: number) {
    return this.saved.findLast((s) => s.step <= step)!
  }

  dropAfter(step: number) {
    while (this.saved.length && this.saved.at(-1)!.step > step) this.bytes -= size(this.saved.pop()!.weights)
  }

  /** Remove the snapshot that leaves the smallest gap for how old it is. */
  private thin(now: number) {
    let best = 1
    let least = Infinity
    for (let i = 1; i < this.saved.length - 1; i++) {
      const cost = (this.saved[i + 1].step - this.saved[i - 1].step) / (now - this.saved[i].step)
      if (cost < least) [best, least] = [i, cost]
    }
    this.bytes -= size(this.saved.splice(best, 1)[0].weights)
  }
}

const size = (w: Weights) => w.parameters.byteLength + w.memory.byteLength
