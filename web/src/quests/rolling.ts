// Two weights and the loss they give, seen from above. Shows why momentum helps in a long, narrow valley.
import { update, type Weights } from '../engine/optimizer'
import { Session } from '../engine/session'
import { chain } from '../graph/build'

/** Weight 1, then weight 2. */
export type Spot = readonly [number, number]

export const START: Spot = [-1, 5.5]
export const STEPS = 40
/** Close to the largest rate plain steps survive here, so the comparison is fair to them. */
export const RATE = 0.85
/** Input 2 is made this much smaller, as if measured in another unit. That is what stretches the valley. */
const SMALLER = 0.12
/** Finishing this close to the lowest point counts as getting there. */
export const HOME = 0.5
/** Rolling this far beyond the lowest point counts as far too much. */
export const PAST = 3

const session = new Session(chain({
  dataset: { name: 'groups', samples: 120, noise: 0.25, validation: 0, test: 0, normalize: false },
  layers: [{ type: 'dense', units: 1, init: 'zeros', bias: false }],
  loss: 'mse',
  optimizer: {},
}))
const { y, count, x: original } = session.data.train
const x = original.map((v, i) => (i % 2 ? v * SMALLER : v))

export function read([w1, w2]: Spot): { loss: number; gradient: Spot } {
  const { network } = session
  const p = Float64Array.of(w1, w2)
  const pass = network.forward(p, x, count)
  const { loss, blame } = network.loss(pass.outputs.get(network.prediction)!, y)
  const [g1, g2] = network.backward(p, pass, blame).gradients
  return { loss, gradient: [g1, g2] }
}

/** The loss is an exact bowl here, so three gradients describe all of it. */
const bowl = (() => {
  const [o, a, b] = ([[0, 0], [1, 0], [0, 1]] as const).map((s) => read(s).gradient)
  const xx = a[0] - o[0], xy = a[1] - o[1], yy = b[1] - o[1]
  const det = xx * yy - xy * xy
  const middle = (xx + yy) / 2
  const apart = Math.hypot((xx - yy) / 2, xy)
  return {
    lowest: [(xy * o[1] - yy * o[0]) / det, (xy * o[0] - xx * o[1]) / det] as Spot,
    steep: middle + apart,
    flat: middle - apart,
    /** Direction of the steep side, measured from weight 1 towards weight 2. */
    angle: Math.atan2(2 * xy, xx - yy) / 2,
  }
})()
export const LOWEST = bowl.lowest
/** Plain steps fly out of the valley above this learning rate. */
export const LARGEST_RATE = 2 / bowl.steep

/** Points around the bowl that all have the same loss. */
export function ring(loss: number, points = 90): Spot[] {
  const height = 2 * (loss - read(LOWEST).loss)
  const across = Math.sqrt(height / bowl.steep), along = Math.sqrt(height / bowl.flat)
  const c = Math.cos(bowl.angle), s = Math.sin(bowl.angle)
  return Array.from({ length: points }, (_, i) => {
    const t = (2 * Math.PI * i) / points
    const a = across * Math.cos(t), b = along * Math.sin(t)
    return [LOWEST[0] + a * c - b * s, LOWEST[1] + a * s + b * c]
  })
}

/** Every spot visited, the start included. Without momentum these are plain steps. */
export function roll(momentum: number): Spot[] {
  const path: Spot[] = [START]
  let weights: Weights = { parameters: Float64Array.from(START), memory: new Float64Array(2) }
  for (let step = 0; step < STEPS; step++) {
    const gradient = Float64Array.from(read(path[step]).gradient)
    weights = update(weights, gradient, [[0, 2]], { kind: 'momentum', learningRate: RATE, momentum, weightDecay: 0 }, step)
    path.push([weights.parameters[0], weights.parameters[1]])
  }
  return path
}

export const distance = (spot: Spot) => Math.hypot(spot[0] - LOWEST[0], spot[1] - LOWEST[1])
/** How far beyond the lowest point it ever got, along the valley. */
export const furthestPast = (path: readonly Spot[]) => Math.max(0, ...path.map((s) => LOWEST[1] - s[1]))
