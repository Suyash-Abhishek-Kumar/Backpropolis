import { pinKey, validate } from '../graph/validate'
import type { Block, BlockOf, DenseSettings, Graph } from '../graph/types'
import type { Examples } from './datasets'
import { random } from './random'

/** Where one Dense block's numbers live in the flat parameter list. */
export type DenseLayout = {
  block: string
  inputs: number
  units: number
  /** Weight from input i to neuron u is at weights + u * inputs + i, like PyTorch. */
  weights: number
  /** Bias of neuron u is at bias + u, or null if the block has none. */
  bias: number | null
  /** Does it feed the loss? If not, it never changes. */
  trained: boolean
}

/** Everything computed going forward for one batch. */
export type Pass = {
  count: number
  /** Each block's output, `count` rows of its size. */
  outputs: Map<string, Float64Array>
  /** For each Dropout block: 0 for silenced values, otherwise the scale-up. */
  masks: Map<string, Float64Array>
}

export type Backward = {
  /** How the batch loss changes with each parameter. Same layout as the parameters. */
  gradients: Float64Array
  /** How the batch loss changes with each block's output ("blame"). */
  blame: Map<string, Float64Array>
}

type Layer = BlockOf<'dense' | 'activation' | 'dropout' | 'softmax'>
type Node = { block: Layer; source: string; inputs: number; outputs: number; dense?: DenseLayout }

const sigmoid = (v: number) => (v >= 0 ? 1 / (1 + Math.exp(-v)) : Math.exp(v) / (1 + Math.exp(v)))

/** A checked graph, ready to calculate. Holds no weights: those are passed in. */
export class Network {
  readonly dense: DenseLayout[] = []
  readonly parameterCount: number
  readonly lossKind: BlockOf<'loss'>['settings']['kind']
  /** The block whose output goes into the loss, and how many values it has. */
  readonly prediction: string
  readonly predictionSize: number
  private readonly nodes: Node[] = []
  private readonly dataId: string

  constructor(readonly graph: Graph) {
    const checked = validate(graph)
    if (!checked.ok) {
      throw new Error(checked.problems.filter((p) => p.level === 'error').map((p) => p.message).join(' '))
    }
    const source = (block: string, pin: string) =>
      graph.wires.find((w) => w.to.block === block && w.to.pin === pin)!.from.block
    const size = (id: string) => {
      const shape = checked.shapes.get(pinKey(id, 'y')) ?? checked.shapes.get(pinKey(id, 'x'))
      return shape?.kind === 'values' ? shape.size : 0
    }
    const only = <T extends Block['type']>(type: T) => graph.blocks.find((b) => b.type === type) as BlockOf<T>

    this.dataId = only('dataset').id
    const loss = only('loss')
    this.lossKind = loss.settings.kind
    this.prediction = source(loss.id, 'prediction')
    this.predictionSize = size(this.prediction)

    const trained = new Set<string>()
    for (let id = this.prediction; id !== this.dataId; id = source(id, 'x')) trained.add(id)

    let offset = 0
    for (const block of checked.order) {
      if (block.type === 'dataset' || block.type === 'loss' || block.type === 'optimizer' || block.type === 'probe') continue
      const from = source(block.id, 'x')
      const node: Node = { block, source: from, inputs: size(from), outputs: size(block.id) }
      if (block.type === 'dense') {
        const { inputs, outputs: units } = node
        const weights = offset
        offset += inputs * units
        const bias = block.settings.bias ? offset : null
        if (bias !== null) offset += units
        node.dense = { block: block.id, inputs, units, weights, bias, trained: trained.has(block.id) }
        this.dense.push(node.dense)
      }
      this.nodes.push(node)
    }
    this.parameterCount = offset
  }

  initialParameters(): Float64Array {
    const p = new Float64Array(this.parameterCount)
    for (const d of this.dense) {
      const next = random(this.graph.seed, 'weights', d.block)
      const settings = this.graph.blocks.find((b) => b.id === d.block)!.settings as DenseSettings
      if (settings.init === 'manual') {
        // The validator has checked that the numbers fit this block.
        const { weights, bias } = settings.manual!
        for (let u = 0; u < d.units; u++) {
          for (let i = 0; i < d.inputs; i++) p[d.weights + u * d.inputs + i] = weights[u][i]
          if (d.bias !== null) p[d.bias + u] = bias[u]
        }
        continue
      }
      const reach = {
        zeros: 0,
        random: 1,
        xavier: Math.sqrt(6 / (d.inputs + d.units)),
        he: Math.sqrt(6 / d.inputs),
      }[settings.init]
      for (let i = 0; i < d.inputs * d.units; i++) p[d.weights + i] = (next() * 2 - 1) * reach
      // Xavier and He start biases at zero, as is usual.
      if (d.bias !== null && settings.init === 'random') {
        for (let u = 0; u < d.units; u++) p[d.bias + u] = next() * 2 - 1
      }
    }
    return p
  }

  /** Give `dropoutStep` while training. Without it, Dropout lets everything through. */
  forward(p: Float64Array, x: Float64Array, count: number, dropoutStep?: number): Pass {
    const outputs = new Map([[this.dataId, x]])
    const masks = new Map<string, Float64Array>()
    for (const { block, source, inputs, outputs: size, dense } of this.nodes) {
      const a = outputs.get(source)!
      const y = new Float64Array(count * size)
      switch (block.type) {
        case 'dense': {
          const { weights, bias } = dense!
          for (let n = 0; n < count; n++) {
            for (let u = 0; u < size; u++) {
              let sum = bias === null ? 0 : p[bias + u]
              const w = weights + u * inputs
              for (let i = 0; i < inputs; i++) sum += a[n * inputs + i] * p[w + i]
              y[n * size + u] = sum
            }
          }
          break
        }
        case 'activation':
          if (block.settings.kind === 'relu') for (let i = 0; i < y.length; i++) y[i] = a[i] > 0 ? a[i] : 0
          else if (block.settings.kind === 'tanh') for (let i = 0; i < y.length; i++) y[i] = Math.tanh(a[i])
          else if (block.settings.kind === 'step') for (let i = 0; i < y.length; i++) y[i] = a[i] > 0 ? 1 : 0
          else for (let i = 0; i < y.length; i++) y[i] = sigmoid(a[i])
          break
        case 'dropout': {
          const { rate } = block.settings
          if (dropoutStep === undefined || rate === 0) {
            y.set(a)
            break
          }
          // Survivors are scaled up, so the total stays about the same.
          const next = random(this.graph.seed, 'dropout', block.id, dropoutStep)
          const mask = Float64Array.from(y, () => (next() < rate ? 0 : 1 / (1 - rate)))
          masks.set(block.id, mask)
          for (let i = 0; i < y.length; i++) y[i] = a[i] * mask[i]
          break
        }
        case 'softmax':
          for (let n = 0; n < count; n++) softmaxRow(a, y, n * size, size)
      }
      outputs.set(block.id, y)
    }
    return { count, outputs, masks }
  }

  /** Average loss over the batch, and how it changes with each predicted value. */
  loss(prediction: Float64Array, target: Float64Array): { loss: number; blame: Float64Array } {
    const n = target.length
    const blame = new Float64Array(prediction.length)
    let total = 0
    if (this.lossKind === 'mse') {
      for (let i = 0; i < n; i++) {
        const off = prediction[i] - target[i]
        total += off * off
        blame[i] = (2 * off) / n
      }
    } else if (this.lossKind === 'binary-cross-entropy') {
      for (let i = 0; i < n; i++) {
        const s = prediction[i]
        // Written this way so that very large scores can't overflow.
        total += Math.max(s, 0) - s * target[i] + Math.log1p(Math.exp(-Math.abs(s)))
        blame[i] = (sigmoid(s) - target[i]) / n
      }
    } else {
      const size = this.predictionSize
      for (let i = 0; i < n; i++) {
        const answer = i * size + target[i]
        total += softmaxRow(prediction, blame, i * size, size) - prediction[answer]
        blame[answer] -= 1
      }
      for (let i = 0; i < blame.length; i++) blame[i] /= n
    }
    return { loss: total / n, blame }
  }

  /** Walk the network in reverse, passing the blame back along the wires. */
  backward(p: Float64Array, pass: Pass, predictionBlame: Float64Array): Backward {
    const gradients = new Float64Array(this.parameterCount)
    const blame = new Map([[this.prediction, predictionBlame]])
    for (let k = this.nodes.length - 1; k >= 0; k--) {
      const { block, source, inputs, outputs: size, dense } = this.nodes[k]
      const g = blame.get(block.id)
      if (!g) continue // doesn't lead to the loss
      const a = pass.outputs.get(source)!
      const y = pass.outputs.get(block.id)!
      const back = new Float64Array(a.length)
      switch (block.type) {
        case 'dense': {
          const { weights, bias } = dense!
          for (let n = 0; n < pass.count; n++) {
            for (let u = 0; u < size; u++) {
              const share = g[n * size + u]
              if (share === 0) continue
              if (bias !== null) gradients[bias + u] += share
              const w = weights + u * inputs
              for (let i = 0; i < inputs; i++) {
                gradients[w + i] += share * a[n * inputs + i]
                back[n * inputs + i] += share * p[w + i]
              }
            }
          }
          break
        }
        case 'activation':
          if (block.settings.kind === 'relu') for (let i = 0; i < y.length; i++) back[i] = a[i] > 0 ? g[i] : 0
          else if (block.settings.kind === 'tanh') for (let i = 0; i < y.length; i++) back[i] = g[i] * (1 - y[i] * y[i])
          // A step is flat on both sides of the jump, so no blame gets through.
          else if (block.settings.kind === 'step') back.fill(0)
          else for (let i = 0; i < y.length; i++) back[i] = g[i] * y[i] * (1 - y[i])
          break
        case 'dropout': {
          const mask = pass.masks.get(block.id)
          for (let i = 0; i < y.length; i++) back[i] = mask ? g[i] * mask[i] : g[i]
          break
        }
        case 'softmax':
          for (let n = 0; n < pass.count; n++) {
            let mix = 0
            for (let i = n * size; i < (n + 1) * size; i++) mix += g[i] * y[i]
            for (let i = n * size; i < (n + 1) * size; i++) back[i] = y[i] * (g[i] - mix)
          }
      }
      blame.set(source, back)
    }
    return { gradients, blame }
  }

  /** Turn raw scores into what a person wants to read: probabilities, or plain numbers. */
  readable(prediction: Float64Array): Float64Array {
    if (this.lossKind === 'mse') return prediction
    if (this.lossKind === 'binary-cross-entropy') return prediction.map(sigmoid)
    const out = new Float64Array(prediction.length)
    for (let i = 0; i < out.length; i += this.predictionSize) softmaxRow(prediction, out, i, this.predictionSize)
    return out
  }

  /** Loss and accuracy on a set of examples, with Dropout off. */
  evaluate(p: Float64Array, e: Examples, binary: boolean): { loss: number; accuracy: number | null } | null {
    if (e.count === 0) return null
    const prediction = this.forward(p, e.x, e.count).outputs.get(this.prediction)!
    const { loss } = this.loss(prediction, e.y)
    if (this.lossKind === 'mse' && !binary) return { loss, accuracy: null }
    let right = 0
    for (let i = 0; i < e.count; i++) {
      let answer: number
      if (this.lossKind === 'cross-entropy') {
        answer = 0
        for (let c = 1; c < this.predictionSize; c++) {
          if (prediction[i * this.predictionSize + c] > prediction[i * this.predictionSize + answer]) answer = c
        }
      } else answer = prediction[i] > (this.lossKind === 'mse' ? 0.5 : 0) ? 1 : 0
      if (answer === e.y[i]) right++
    }
    return { loss, accuracy: right / e.count }
  }
}

/** Writes softmax of one row into `out`. Returns log(sum(exp(row))), used by the loss. */
function softmaxRow(row: Float64Array, out: Float64Array, start: number, size: number): number {
  let top = -Infinity
  for (let i = start; i < start + size; i++) top = Math.max(top, row[i])
  let sum = 0
  for (let i = start; i < start + size; i++) sum += out[i] = Math.exp(row[i] - top)
  for (let i = start; i < start + size; i++) out[i] /= sum
  return top + Math.log(sum)
}
