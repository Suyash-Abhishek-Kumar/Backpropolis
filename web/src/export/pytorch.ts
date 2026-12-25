// Writes a network as a PyTorch script that runs on its own. One way only:
// the script is for reading and changing outside the editor.
import { DATASETS } from '../graph/blocks'
import type { Block, BlockOf, DatasetSettings, Graph } from '../graph/types'
import { validate } from '../graph/validate'

/** `block` is the block a line comes from, if it is about just one. */
export type Line = { text: string; block: string | null }

/** Roughly how long the script trains. */
const STEPS = 1000

export function toPyTorch(graph: Graph): Line[] {
  const checked = validate(graph)
  if (!checked.ok) throw new Error('Only a finished network can be written as code.')
  const only = <T extends Block['type']>(type: T) => graph.blocks.find((b) => b.type === type) as BlockOf<T>
  const dataset = only('dataset'), loss = only('loss'), optimizer = only('optimizer')
  const data = dataset.settings
  const { task } = DATASETS[data.name]
  const mnist = data.name === 'mnist'

  // Every layer has one input, so what leads to the loss is a single chain.
  const chain: Block[] = []
  const before = (id: string, pin: string) => {
    const wire = graph.wires.find((w) => w.to.block === id && w.to.pin === pin)!
    return graph.blocks.find((b) => b.id === wire.from.block)!
  }
  for (let b = before(loss.id, 'prediction'); b.type !== 'dataset'; b = before(b.id, 'x')) chain.unshift(b)
  const unused = graph.blocks.filter((b) => ['dense', 'activation', 'dropout', 'softmax'].includes(b.type) && !chain.includes(b))

  const lines: Line[] = []
  const add = (block: string | null, ...texts: string[]) => { for (const text of texts) lines.push({ text, block }) }

  add(null,
    '# Made with Backpropolis.',
    `# To run it: pip install torch${mnist ? ' torchvision' : ''}, then: python network.py`,
    '# Random numbers differ from the editor\'s, so expect similar results, not identical ones.',
  )
  // Names can come from a file someone else made: quoted, they can't break out of the comment.
  if (unused.length) add(null, `# Left out, because it doesn't lead to the loss: ${unused.map((b) => JSON.stringify(b.id)).join(', ')}`)
  add(null, 'import torch', 'from torch import nn')
  if (mnist) add(null, 'from torchvision.datasets import MNIST')
  add(null, '', `torch.manual_seed(${graph.seed})`, '')

  // Data
  const held = data.name === 'xor-corners' ? 0 : Math.round(data.samples * data.validation)
  const tests = data.name === 'xor-corners' ? 0 : mnist ? (data.test > 0 ? 1000 : 0) : Math.round(data.samples * data.test)
  add(dataset.id, `# Data: ${DATASETS[data.name].title}`, ...makeData(data))
  if (loss.settings.kind !== 'cross-entropy' && task !== 'number') add(dataset.id, 'y = y.float().unsqueeze(1)  # one column, like the prediction')
  const parts = ['train', ...(held ? ['val'] : []), ...(tests ? ['test'] : [])]
  if (held || (tests && !mnist)) {
    const cut = held + (mnist ? 0 : tests)
    add(dataset.id, '', '# Hold some examples back', 'order = torch.randperm(len(x))', 'x, y = x[order], y[order]')
    if (held) add(dataset.id, `x_val, y_val = x[:${held}], y[:${held}]`)
    if (tests && !mnist) add(dataset.id, `x_test, y_test = x[${held}:${cut}], y[${held}:${cut}]`)
    add(dataset.id, `x_train, y_train = x[${cut}:], y[${cut}:]`)
  } else add(dataset.id, 'x_train, y_train = x, y')
  if (mnist && tests) {
    add(dataset.id, 'digits = MNIST("data", train=False, download=True)',
      `x_test, y_test = digits.data[:${tests}].reshape(-1, 784) / 255, digits.targets[:${tests}]`)
  }
  if (data.normalize) {
    add(dataset.id, '', '# Normalize, using only the training examples to measure',
      mnist ? 'mean, spread = x_train.mean(), x_train.std()' : 'mean, spread = x_train.mean(dim=0), x_train.std(dim=0, correction=0)',
      ...parts.map((p) => `x_${p} = (x_${p} - mean) / spread`))
  }

  // Network
  add(null, '', '# Network')
  if (chain.some((b) => b.type === 'activation' && b.settings.kind === 'step')) {
    add(null, 'class Step(nn.Module):', '    def forward(self, x):',
      '        return (x > 0).to(x.dtype) + 0 * x  # the slope is 0, so nothing before it learns', '')
  }
  add(null, 'model = nn.Sequential(')
  let size = DATASETS[data.name].inputs
  const starts: Line[] = []
  chain.forEach((b, i) => {
    let layer = ''
    if (b.type === 'dense') {
      const { units, bias } = b.settings
      layer = `nn.Linear(${size}, ${units}${bias ? '' : ', bias=False'})`
      size = units
      for (const text of startingWeights(b, `model[${i}]`)) starts.push({ text: `    ${text}`, block: b.id })
    } else if (b.type === 'activation') layer = { relu: 'nn.ReLU()', sigmoid: 'nn.Sigmoid()', tanh: 'nn.Tanh()', step: 'Step()' }[b.settings.kind]
    else if (b.type === 'dropout') layer = `nn.Dropout(${b.settings.rate})`
    else if (b.type === 'softmax') layer = 'nn.Softmax(dim=1)'
    add(b.id, `    ${layer},`)
  })
  add(null, ')', '', '# Starting weights', 'with torch.no_grad():')
  lines.push(...starts)

  // Loss and optimizer
  const kind = loss.settings.kind
  const says = {
    mse: '',
    'binary-cross-entropy': '  # applies sigmoid itself',
    'cross-entropy': '  # applies softmax itself',
  }[kind]
  add(null, '')
  add(loss.id, `loss_function = ${{ mse: 'nn.MSELoss', 'binary-cross-entropy': 'nn.BCEWithLogitsLoss', 'cross-entropy': 'nn.CrossEntropyLoss' }[kind]}()${says}`)
  const o = optimizer.settings
  const decay = o.weightDecay ? `, weight_decay=${o.weightDecay}` : ''
  add(optimizer.id, `optimizer = ${{
    sgd: `torch.optim.SGD(model.parameters(), lr=${o.learningRate}${decay})`,
    momentum: `torch.optim.SGD(model.parameters(), lr=${o.learningRate}, momentum=${o.momentum}${decay})`,
    adam: `torch.optim.Adam(model.parameters(), lr=${o.learningRate}${o.momentum === 0.9 ? '' : `, betas=(${o.momentum}, 0.999)`}${decay})`,
  }[o.kind]}`)

  // Measuring
  const right = task === 'number' ? null
    : kind === 'cross-entropy' ? 'prediction.argmax(dim=1) == y' : `(prediction > ${kind === 'mse' ? 0.5 : 0}) == (y == 1)`
  add(null, '', 'def report(name, x, y):', '    model.eval()  # switches Dropout off', '    with torch.no_grad():', '        prediction = model(x)',
    '    text = f"{name}: loss {loss_function(prediction, y):.3f}"')
  if (right) add(null, `    right = (${right}).float().mean()`, '    text += f", {right:.1%} right"')
  add(null, '    print(text)', '')

  // Training
  const count = data.name === 'xor-corners' ? 4 : data.samples - held - (mnist ? 0 : tests)
  const perEpoch = Math.ceil(count / data.batchSize)
  const epochs = Math.max(1, Math.ceil(STEPS / perEpoch))
  const shown = parts.filter((p) => p !== 'test')
  add(null, '# Training', `EPOCHS = ${epochs}  # ${(epochs * perEpoch).toLocaleString('en')} steps`)
  add(dataset.id, `BATCH = ${data.batchSize}`)
  add(null, 'for epoch in range(1, EPOCHS + 1):', '    model.train()', '    for batch in torch.randperm(len(x_train)).split(BATCH):',
    '        loss = loss_function(model(x_train[batch]), y_train[batch])',
    '        optimizer.zero_grad()', '        loss.backward()   # work out every gradient', '        optimizer.step()  # move every weight',
    `    if epoch % ${Math.max(1, Math.round(epochs / 8))} == 0 or epoch == EPOCHS:`,
    '        print(f"Epoch {epoch}")',
    ...shown.map((p) => `        report("  ${p === 'val' ? 'unseen' : 'training'}", x_${p}, y_${p})`))
  if (tests) add(null, '', '# Look at this once, at the very end', 'report("Final test", x_test, y_test)')
  return lines
}

export const asText = (lines: readonly Line[]) => lines.map((l) => l.text).join('\n') + '\n'

function startingWeights(b: BlockOf<'dense'>, name: string): string[] {
  const { init, bias, manual } = b.settings
  if (init === 'manual') {
    return [
      `${name}.weight.copy_(torch.tensor(${JSON.stringify(manual!.weights)}, dtype=torch.float))`,
      ...(bias ? [`${name}.bias.copy_(torch.tensor(${JSON.stringify(manual!.bias)}, dtype=torch.float))`] : []),
    ]
  }
  const weight = {
    zeros: `nn.init.zeros_(${name}.weight)`,
    random: `nn.init.uniform_(${name}.weight, -1, 1)`,
    xavier: `nn.init.xavier_uniform_(${name}.weight)`,
    he: `nn.init.kaiming_uniform_(${name}.weight, nonlinearity="relu")`,
  }[init]
  return [weight, ...(bias ? [init === 'random' ? `nn.init.uniform_(${name}.bias, -1, 1)` : `nn.init.zeros_(${name}.bias)`] : [])]
}

/** The same recipes as in engine/datasets.ts. They leave `x` and `y` behind. */
function makeData({ name, samples: n, noise }: DatasetSettings): string[] {
  const jitter = noise ? [`x += ${noise} * torch.randn(n, 2)`] : []
  const two = (one: string, zero: string) => `torch.where(y == 1, ${one}, ${zero})`
  switch (name) {
    case 'xor-corners':
      return ['x = torch.tensor([[0., 0.], [0., 1.], [1., 0.], [1., 1.]])', 'y = torch.tensor([0, 1, 1, 0])']
    case 'groups':
      return [`n = ${n}`, 'y = torch.arange(n) % 2', `x = torch.stack([${two('1.4', '0.3')}, ${two('0.4', '1.2')}], dim=1)`, ...jitter]
    case 'xor':
      return [`n = ${n}`, 'sides = torch.stack([torch.arange(n) % 2, torch.arange(n) // 2 % 2], dim=1)',
        'x = (2 * sides - 1) * (0.15 + 0.85 * torch.rand(n, 2))', ...jitter, 'y = sides[:, 0] ^ sides[:, 1]']
    case 'circles':
      return [`n = ${n}`, 'y = torch.arange(n) % 2  # 1 is the inner disc, 0 the ring', 'angle = 2 * torch.pi * torch.rand(n)',
        `radius = ${two('0.4 * torch.rand(n).sqrt()', '0.75 + 0.25 * torch.rand(n)')}`,
        'x = torch.stack([radius * angle.cos(), radius * angle.sin()], dim=1)', ...jitter]
    case 'moons':
      return [`n = ${n}`, 'y = torch.arange(n) % 2', 'angle = torch.pi * torch.rand(n)', 'x = torch.stack([',
        `    ${two('1 - angle.cos()', 'angle.cos()')},`, `    ${two('0.5 - angle.sin()', 'angle.sin()')},`, '], dim=1)', ...jitter]
    case 'spirals':
      return [`n = ${n}`, 'y = torch.arange(n) % 2', 'along = (torch.arange(n) // 2) / max(1, n // 2 - 1)',
        'angle = 2.5 * torch.pi * along + torch.pi * y', 'radius = 0.1 + 0.9 * along',
        'x = torch.stack([radius * angle.cos(), radius * angle.sin()], dim=1)', ...jitter]
    case 'blobs':
      return [`n = ${n}`, 'y = torch.arange(n) % 3', 'angle = 2 * torch.pi * y / 3 + torch.pi / 2',
        `x = torch.stack([angle.cos(), angle.sin()], dim=1) + ${Number((0.15 + noise).toFixed(6))} * torch.randn(n, 2)`]
    case 'curve':
      return [`n = ${n}`, 'x = 2 * torch.rand(n, 1) - 1', `y = torch.sin(torch.pi * x)${noise ? ` + ${noise} * torch.randn(n, 1)` : ''}`]
    case 'mnist':
      return ['digits = MNIST("data", train=True, download=True)', `x, y = digits.data[:${n}].reshape(-1, 784) / 255, digits.targets[:${n}]`]
  }
}
