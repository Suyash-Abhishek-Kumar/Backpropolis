import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { STARTERS } from '../editor/starters'
import { parseMnist } from '../engine/datasets'
import { Session } from '../engine/session'
import { chain } from '../graph/build'
import type { Graph } from '../graph/types'
import { validate } from '../graph/validate'
import { QUESTS } from '../quests/quests'
import { asText, toPyTorch } from './pytorch'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const python = here('../../../.venv/bin/python')
const hasTorch = existsSync(python) && spawnSync(python, ['-c', 'import torch']).status === 0
const mnist = () => parseMnist(gunzipSync(readFileSync(here('../../public/data/mnist-6000.bin'))))

const bce = 'binary-cross-entropy' as const
const relu = { type: 'activation', kind: 'relu' } as const
const dense = (units: number, init?: 'random' | 'zeros' | 'he' | 'xavier') => ({ type: 'dense', units, ...(init && { init }) }) as const
const moons = (layers: Parameters<typeof chain>[0]['layers'], optimizer = {}, loss: Parameters<typeof chain>[0]['loss'] = bce, dataset = {}) =>
  chain({ dataset: { name: 'moons', ...dataset }, layers, loss, optimizer })

function withExtraBranch(): Graph {
  const g = moons([dense(4), relu, dense(1)])
  return {
    ...g,
    blocks: [...g.blocks, { id: 'side', type: 'dense', settings: { units: 3, bias: true, init: 'xavier', manual: null } }, { id: 'probe-1', type: 'probe', settings: {} }],
    wires: [...g.wires, { from: { block: 'dense-1', pin: 'y' }, to: { block: 'side', pin: 'x' } }, { from: { block: 'side', pin: 'y' }, to: { block: 'probe-1', pin: 'x' } }],
  }
}

const GRAPHS: Record<string, Graph> = {
  ...Object.fromEntries(STARTERS.map((s) => [`starter ${s.id}`, s.graph()])),
  ...Object.fromEntries(QUESTS.flatMap((q) => (q.play?.where === 'editor' ? [[`quest ${q.id}`, q.play.graph()]] : []))),
  momentum: moons([dense(5), relu, dense(1)], { kind: 'momentum', momentum: 0.7, weightDecay: 0.01 }),
  'adam with another beta': moons([dense(5), relu, dense(1)], { momentum: 0.6, weightDecay: 0.1 }),
  'random and zero starts': moons([dense(5, 'random'), { type: 'activation', kind: 'sigmoid' }, dense(3, 'he'), relu, dense(1, 'zeros')]),
  'dropout and no bias': moons([{ type: 'dense', units: 6, bias: false }, relu, { type: 'dropout', rate: 0.3 }, dense(1)]),
  'softmax in the middle': moons([dense(4), { type: 'softmax' }, dense(2)], {}, 'cross-entropy'),
  'squared error for two classes': moons([dense(4), relu, dense(1)], { kind: 'sgd' }, 'mse'),
  'nothing held back': moons([dense(4), relu, dense(1)], {}, bce, { validation: 0, test: 0, normalize: false }),
  'only a test set': moons([dense(4), relu, dense(1)], {}, bce, { validation: 0 }),
  'step in the middle': moons([dense(4), { type: 'activation', kind: 'step' }, dense(1)]),
  groups: moons([dense(1)], {}, bce, { name: 'groups' }),
  xor: moons([dense(8), relu, dense(1)], {}, bce, { name: 'xor' }),
  'a branch that goes nowhere': withExtraBranch(),
}
const ready = Object.entries(GRAPHS).filter(([, g]) => validate(g).ok)

describe('the PyTorch code', () => {
  it('says which block each line comes from', () => {
    const graph = moons([dense(8), relu, { type: 'dropout', rate: 0.2 }, dense(1)], { weightDecay: 0.01 })
    const lines = toPyTorch(graph)
    const of = (id: string) => lines.filter((l) => l.block === id).map((l) => l.text.trim())
    expect(of('dense-1')).toEqual(['nn.Linear(2, 8),', 'nn.init.xavier_uniform_(model[0].weight)', 'nn.init.zeros_(model[0].bias)'])
    expect(of('activation-2')).toEqual(['nn.ReLU(),'])
    expect(of('dropout-3')).toEqual(['nn.Dropout(0.2),'])
    expect(of('optimizer')).toEqual(['optimizer = torch.optim.Adam(model.parameters(), lr=0.01, weight_decay=0.01)'])
    for (const b of graph.blocks) expect(of(b.id).length, b.id).toBeGreaterThan(0)
  })

  it('needs a finished network', () => {
    expect(() => toPyTorch({ version: 1, seed: 1, blocks: [], wires: [] })).toThrow('finished')
  })

  it('mentions blocks it leaves out', () => {
    expect(asText(toPyTorch(withExtraBranch()))).toContain('doesn\'t lead to the loss: "side"')
  })

  it('keeps odd block names from a file inside the comment', () => {
    const name = 'x\nimport os'
    const g = JSON.parse(JSON.stringify(withExtraBranch()).replaceAll('"side"', JSON.stringify(name))) as Graph
    const lines = asText(toPyTorch(g)).split('\n')
    expect(lines.filter((l) => l.includes('import os'))).toEqual([expect.stringMatching(/^# /)])
  })
})

// Needs PyTorch in the project's .venv, so it is skipped where there is none.
describe.skipIf(!hasTorch)('run in real PyTorch', () => {
  type Result = { error?: string; start: number[]; steps: { loss: number; weights: number[] }[]; printed: string; shapes: number[][] }
  const ask = (cases: unknown[]) => JSON.parse(execFileSync(python, [here('../../../scripts/check_export.py')], {
    input: JSON.stringify(cases), maxBuffer: 1 << 28, encoding: 'utf8',
  })) as Result[]
  const STEPS = 4

  it('takes the same training steps as our engine, for every kind of network', () => {
    const digits = mnist()
    const runs = ready.map(([name, graph]) => {
      const s = new Session(graph, { mnist: digits })
      const kept = s.network.dense.filter((d) => d.trained)
      // The weights in the script's order, without blocks it leaves out.
      const pick = (p: Float64Array) => kept.flatMap((d) => [
        ...p.subarray(d.weights, d.weights + d.inputs * d.units), ...(d.bias === null ? [] : p.subarray(d.bias, d.bias + d.units)),
      ])
      const random = graph.blocks.some((b) => b.type === 'dropout')
      const weights = pick(s.before)
      const steps = Array.from({ length: random ? 0 : STEPS }, () => {
        const { batch, loss } = s.detail
        const x = Array.from(batch.x), y = Array.from(batch.y)
        s.nextStep()
        return { x, y, loss, after: pick(s.before) }
      })
      return { name, graph, weights, steps, code: asText(toPyTorch(graph)) }
    })
    const results = ask(runs.map(({ code, weights, steps }) => ({ code, weights, steps, train: false, trainMode: true })))
    const far = (a: number[], b: number[]) => a.length !== b.length ? Infinity : a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0)
    runs.forEach(({ name, steps, weights }, k) => {
      const r = results[k]
      expect(r.error, name).toBeUndefined()
      expect(r.start, name).toHaveLength(weights.length)
      steps.forEach((step, i) => {
        // Adam divides by the size of the gradient, so tiny rounding differences can grow a little.
        expect(Math.abs(step.loss - r.steps[i].loss) / Math.max(1, Math.abs(step.loss)), `${name}, loss at step ${i}`).toBeLessThan(1e-6)
        expect(far(step.after, r.steps[i].weights) / Math.max(1, ...step.after.map(Math.abs)), `${name}, weights after step ${i}`).toBeLessThan(1e-6)
      })
      // Weights typed in by hand arrive unchanged.
      if (name === 'starter xor-by-hand') expect(far(r.start, weights)).toBeLessThan(1e-6)
    })
    expect(runs.length).toBeGreaterThan(20)
  }, 60_000)

  it('starts with weights that reach as far as ours', () => {
    const top = (v: ArrayLike<number>) => Array.from(v).reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    const inits = ['random', 'xavier', 'he', 'zeros'] as const
    // The middle block is 40 to 60, and has far more weights than the others.
    const graphs = inits.map((init) => moons([dense(40, 'zeros'), relu, { type: 'dense', units: 60, init }, relu, dense(1, 'zeros')]))
    const results = ask(graphs.map((g) => ({ code: asText(toPyTorch(g)), weights: Array.from(new Session(g).before), steps: [], train: false, trainMode: true })))
    inits.forEach((init, i) => {
      expect(results[i].error, init).toBeUndefined()
      const ours = top(new Session(graphs[i]).before)
      if (init === 'zeros') expect([ours, top(results[i].start)]).toEqual([0, 0])
      else expect(top(results[i].start) / ours, init).toBeCloseTo(1, 1)
    })
  }, 60_000)

  it('learns when run as it is', () => {
    const digits = chain({ dataset: { name: 'mnist', samples: 5000, batchSize: 32 }, layers: [dense(64), relu, dense(10)], loss: 'cross-entropy', optimizer: { learningRate: 0.003 } })
    const spiral = moons([dense(16), relu, dense(16), relu, dense(1)], {}, bce, { name: 'spirals', samples: 400, noise: 0.02 })
    const good: [string, Graph, number][] = [
      ['moons', GRAPHS['starter moons'], 95], ['blobs', GRAPHS['starter blobs'], 90], ['digits', digits, 88], ['spiral', spiral, 90],
      ['circles', moons([dense(8), relu, dense(1)], {}, bce, { name: 'circles', noise: 0.03 }), 95],
      ['xor', moons([dense(8), relu, dense(1)], {}, bce, { name: 'xor', noise: 0.05 }), 90],
      ['groups', moons([dense(1)], {}, bce, { name: 'groups' }), 95],
    ]
    const results = ask([...good.map(([, g]) => g), GRAPHS['starter curve']].map((g) => ({ code: asText(toPyTorch(g)), train: true })))
    good.forEach(([name, , atLeast], i) => {
      expect(results[i].error, name).toBeUndefined()
      const score = Number(/Final test: loss [\d.]+, ([\d.]+)% right/.exec(results[i].printed)?.[1])
      expect(score, `${name}\n${results[i].printed}`).toBeGreaterThanOrEqual(atLeast)
    })
    const curve = results.at(-1)!
    expect(Number(/Final test: loss ([\d.]+)/.exec(curve.printed)?.[1]), curve.printed).toBeLessThan(0.05)
  }, 60_000)
})
