// One neuron with two inputs, worked by hand. The maths is the engine's own.
import { Session } from '../engine/session'
import { makePicture } from '../engine/trainer'
import type { Picture, View } from '../engine/protocol'
import { chain } from '../graph/build'

/** Weight 1, weight 2, bias: the order the engine keeps them in. */
export type Knobs = readonly [number, number, number]
export const KNOBS = ['weight 1', 'weight 2', 'bias'] as const

export type Reading = {
  loss: number
  accuracy: number
  /** How the loss changes when each knob grows a little. */
  gradient: Knobs
}

export class Bench {
  readonly picture: Extract<Picture, { kind: 'plane' }>
  private readonly session = new Session(chain({
    dataset: { name: 'groups', samples: 120, noise: 0.25, validation: 0, test: 0, normalize: false },
    layers: [{ type: 'dense', units: 1, init: 'zeros' }],
    loss: 'binary-cross-entropy',
    optimizer: { kind: 'sgd', learningRate: 1 },
  }))
  private readonly plane: Float64Array

  constructor() {
    const { picture, inputs } = makePicture(this.session, 'binary')
    if (picture.kind !== 'plane' || !inputs) throw new Error('The bench needs two inputs.')
    this.picture = picture
    this.plane = inputs
  }

  read(knobs: Knobs): Reading {
    const { network, data: { train } } = this.session
    const p = Float64Array.from(knobs)
    const pass = network.forward(p, train.x, train.count)
    const { loss, blame } = network.loss(pass.outputs.get(network.prediction)!, train.y)
    const g = network.backward(p, pass, blame).gradients
    return { loss, accuracy: network.evaluate(p, train, true)!.accuracy!, gradient: [g[0], g[1], g[2]] }
  }

  /** The guess everywhere on the plane. */
  view(knobs: Knobs): View {
    const { network } = this.session
    const pass = network.forward(Float64Array.from(knobs), this.plane, this.plane.length / 2)
    return { classes: 1, values: Float32Array.from(network.readable(pass.outputs.get(network.prediction)!)) }
  }

  /** One example, with every number on the way to its guess. */
  example(i: number, [w1, w2, bias]: Knobs) {
    const { train } = this.session.data
    const n = i % train.count
    const x1 = train.x[n * 2], x2 = train.x[n * 2 + 1]
    const sum = x1 * w1 + x2 * w2 + bias
    return { x1, x2, sum, guess: 1 / (1 + Math.exp(-sum)), answer: train.y[n] }
  }

  /** The loss for every position of one knob, with the others held still. */
  valley(knobs: Knobs, knob: number, reach: number): { at: number; loss: number }[] {
    return Array.from({ length: reach * 20 + 1 }, (_, i) => {
      const at = Math.round((i * 0.1 - reach) * 10) / 10
      return { at, loss: this.read(knobs.map((k, j) => (j === knob ? at : k)) as unknown as Knobs).loss }
    })
  }
}

/** Every knob moves against its gradient. */
export const stepped = (knobs: Knobs, gradient: Knobs, rate: number): Knobs =>
  knobs.map((k, i) => k - rate * gradient[i]) as unknown as Knobs
