import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chain } from '../graph/build'
import type { DatasetName, Settings } from '../graph/types'
import { makeData, take } from './datasets'
import { Network } from './network'
import { emptyMemory, update, type Weights } from './optimizer'

type Case = {
  dataset: DatasetName; loss: Settings['loss']['kind']; activation: Settings['activation']['kind']; softmax: boolean
  outputs: number; optimizer: Settings['optimizer']['kind']; learningRate: number; weightDecay: number
  x: number[]; y: number[]; start: number[]; prediction: number[]; gradients: number[]; losses: number[]; end: number[]
}
const { cases } = JSON.parse(
  readFileSync(new URL('../../../shared/fixtures/pytorch.json', import.meta.url), 'utf8'),
) as { cases: Case[] }

const closeTo = (got: ArrayLike<number>, want: ArrayLike<number>, tolerance = 1e-9) => {
  expect(got.length).toBe(want.length)
  for (let i = 0; i < want.length; i++) {
    if (!(Math.abs(got[i] - want[i]) <= tolerance)) throw new Error(`Number ${i}: got ${got[i]}, expected ${want[i]}`)
  }
}

describe('matches PyTorch', () => {
  it('has cases to check', () => expect(cases.length).toBeGreaterThan(100))

  it.each(cases.map((c) => [`${c.loss}, ${c.activation}${c.softmax ? ' + softmax' : ''}, ${c.optimizer}, decay ${c.weightDecay}`, c] as const))(
    '%s', (_name, c) => {
      const graph = chain({
        dataset: { name: c.dataset },
        layers: [
          { type: 'dense', units: 5 }, { type: 'activation', kind: c.activation },
          { type: 'dense', units: 4, bias: false },
          c.softmax ? { type: 'softmax' } : { type: 'activation', kind: c.activation },
          { type: 'dense', units: c.outputs },
        ],
        loss: c.loss,
        optimizer: { kind: c.optimizer, learningRate: c.learningRate, weightDecay: c.weightDecay },
      })
      const settings = graph.blocks.find((b) => b.type === 'optimizer')!.settings as Settings['optimizer']
      const network = new Network(graph)
      let weights: Weights = { parameters: Float64Array.from(c.start), memory: emptyMemory(c.optimizer, c.start.length) }
      c.losses.forEach((want, step) => {
        const pass = network.forward(weights.parameters, Float64Array.from(c.x), c.y.length)
        const prediction = pass.outputs.get(network.prediction)!
        const { loss, blame } = network.loss(prediction, Float64Array.from(c.y))
        const { gradients } = network.backward(weights.parameters, pass, blame)
        expect(Math.abs(loss - want)).toBeLessThan(1e-9)
        if (step === 0) {
          closeTo(prediction, c.prediction)
          closeTo(gradients, c.gradients)
        }
        weights = update(weights, gradients, [[0, c.start.length]], settings, step)
      })
      closeTo(weights.parameters, c.end)
    })
})

describe('gradients match a numerical estimate', () => {
  const setups = [
    ['circles', 'binary-cross-entropy', 1], ['circles', 'cross-entropy', 2], ['circles', 'mse', 1],
    ['blobs', 'cross-entropy', 3], ['curve', 'mse', 1],
  ] as const
  it.each(setups)('%s with %s, including dropout', (name, loss, outputs) => {
    const graph = chain({
      dataset: { name, samples: 30 },
      layers: [
        { type: 'dense', units: 6 }, { type: 'activation', kind: 'tanh' }, { type: 'dropout', rate: 0.3 },
        { type: 'dense', units: 4 }, { type: 'softmax' }, { type: 'dense', units: 5 },
        { type: 'activation', kind: 'sigmoid' }, { type: 'dense', units: outputs },
      ],
      loss, optimizer: {},
    })
    const network = new Network(graph)
    const data = makeData(graph.blocks[0].settings as Settings['dataset'], 1)
    const batch = take(data.train, Int32Array.from([0, 1, 2, 3, 4, 5, 6]))
    const p = network.initialParameters()
    const run = (q: Float64Array) => {
      const pass = network.forward(q, batch.x, batch.count, 3)
      return { pass, ...network.loss(pass.outputs.get(network.prediction)!, batch.y) }
    }
    const { pass, blame } = run(p)
    expect([...pass.masks.values()][0]).toContain(0)
    const { gradients } = network.backward(p, pass, blame)
    const nudge = 1e-5
    const estimate = p.map((_, i) => {
      const up = p.slice(), down = p.slice()
      up[i] += nudge
      down[i] -= nudge
      return (run(up).loss - run(down).loss) / (2 * nudge)
    })
    closeTo(gradients, estimate, 1e-8)
  })
})

it('stays finite for huge scores', () => {
  const binary = new Network(chain({ dataset: { name: 'moons' }, layers: [{ type: 'dense', units: 1 }], loss: 'binary-cross-entropy', optimizer: {} }))
  expect(binary.loss(Float64Array.of(5000, -5000), Float64Array.of(0, 0)).loss).toBe(2500)
  const many = new Network(chain({ dataset: { name: 'blobs' }, layers: [{ type: 'dense', units: 3 }], loss: 'cross-entropy', optimizer: {} }))
  const { loss, blame } = many.loss(Float64Array.of(5000, -5000, 0), Float64Array.of(1))
  expect(loss).toBe(10000)
  expect([...blame]).toEqual([1, -1, 0])
})
