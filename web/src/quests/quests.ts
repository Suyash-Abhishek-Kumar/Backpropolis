// The quests themselves. This file is data: a new quest should rarely need new
// code. `goals` is missing on quests that are on the map but not built yet.
import { chain } from '../graph/build'
import type { BlockType, Graph } from '../graph/types'
import { layOut } from '../editor/starters'
import type { Knobs } from './bench'
import type { Goal } from './check'

export type QuestType = 'tutorial' | 'concept' | 'challenge' | 'boss'

export type Quest = {
  id: string
  chapter: number
  type: QuestType
  title: string
  summary: string
  /** All of these must be done first. */
  requires: string[]
  /** A side quest. No main quest may require one. */
  optional?: boolean
  /** The last main quest of its chapter. */
  final?: boolean
  play?: Play
}

/** What makes a quest playable. */
export type Play = {
  /** Shown while playing: what is going on, one paragraph per entry. */
  story: string[]
  goals: Goal[]
  /** Where to look, what it means, what to try. */
  hints: [string, string, string]
  /** Shown after passing. */
  explanation: string[]
} & (
  | {
      where: 'editor'
      graph: () => Graph
      /** Blocks offered on the left. An empty list hides them. */
      allowedBlocks: BlockType[]
      /** Show the training controls. */
      training: boolean
      /** Show how large each layer's gradient is. */
      gradients?: boolean
    }
  /** One example in a tiny network, to follow backwards. */
  | { where: 'trace' }
  /** The step-through page, which can stop inside a single step. */
  | { where: 'step-through' }
  /** One neuron with knobs to turn. The mode decides which controls it has. */
  | { where: 'bench'; mode: 'aim' | 'valley' | 'downhill'; start: Knobs }
)
export type BenchPlay = Extract<Play, { where: 'bench' }>

/** A long chain folded into two rows, Dense above and activations below, so it stays readable. */
function fold(graph: Graph): Graph {
  let column = 0
  const blocks = graph.blocks.map((b) => {
    if (b.type === 'dense') return { ...b, position: { x: ++column * 230, y: 0 } }
    if (b.type === 'activation') return { ...b, position: { x: column * 230 + 115, y: 140 } }
    if (b.type === 'dataset') return { ...b, position: { x: 0, y: 290 } }
    return { ...b, position: { x: (column + (b.type === 'loss' ? 0.5 : 1.4)) * 230, y: 290 } }
  })
  return { ...graph, blocks }
}

export const CHAPTERS = [
  { title: 'Boot up', about: 'Using the tool' },
  { title: 'One neuron', about: 'Weights, loss and learning' },
  { title: 'Going deep', about: 'Layers and backpropagation' },
  { title: 'Real learning', about: 'Overfitting and handwritten digits' },
]

export const LATER_CHAPTERS = ['Vision', 'Sequences', 'Agents']

export const QUESTS: Quest[] = [
  {
    id: 'first-wire', chapter: 0, type: 'tutorial', title: 'First wire', requires: [],
    summary: 'Connect some data to a Probe and see what is inside.',
    play: {
      where: 'editor',
      story: [
        'Everything here is made of blocks, and wires carry numbers from one block to the next.',
        'The Dataset block hands out examples. A Probe shows what is on a wire. Connect the two to see the data.',
      ],
      goals: [
        { text: 'Add a Probe block', check: { kind: 'has-block', type: 'probe' } },
        { text: "Wire the Dataset's x pin to the Probe", check: { kind: 'wired', from: 'dataset', pin: 'x', to: 'probe' } },
      ],
      hints: [
        'Look at the list of blocks on the left, and at the small dots on the edges of each block.',
        'The dots are pins. Values leave a block on its right side and enter on its left side.',
        'Click Probe on the left to add one. Then drag from the dot next to x on the Dataset to the dot next to x on the Probe.',
      ],
      explanation: [
        'Each mark in the Probe is one example. Its two inputs are its position: how far across, and how far up.',
        "The colour and shape show which of two groups it belongs to. That is the right answer, which travels on the Dataset's other pin, target. A network only sees x, and has to work out the answer.",
      ],
      graph: () => ({
        version: 1,
        seed: 1,
        blocks: layOut(chain({
          dataset: { name: 'moons', samples: 300, noise: 0.1 }, layers: [], loss: 'mse', optimizer: {},
        })).blocks.filter((b) => b.type === 'dataset'),
        wires: [],
      }),
      allowedBlocks: ['probe'],
      training: false,
    },
  },
  {
    id: 'press-play', chapter: 0, type: 'tutorial', title: 'Press play', requires: ['first-wire'],
    summary: 'Train a finished network and watch its loss fall.',
    play: {
      where: 'editor',
      story: [
        'This network is ready to go. It has to tell the two moons apart, but its weights are still random, so it is guessing.',
        'Press Train and watch two things at the bottom: the loss, which measures how wrong it is, and the coloured map of its guesses.',
      ],
      goals: [
        { text: 'Start training', check: { kind: 'steps', atLeast: 1 } },
        { text: 'Get the loss down to half of where it started', check: { kind: 'loss-fell-to', fraction: 0.5 } },
        { text: 'Get 95% of unseen examples right', check: { kind: 'unseen-accuracy', atLeast: 0.95 } },
      ],
      hints: [
        'The training controls are below the network.',
        'Each step shows the network a few examples and changes its weights a little. It takes many steps to get good.',
        'Press Train and let it run. If you changed something and it stopped working, press Start over.',
      ],
      explanation: [
        'Nobody told the network where the boundary between the moons is. Each step only asked: which small change to the weights would make the loss a little lower?',
        'The dashed line is the loss on unseen examples, which are never used for training. If it falls too, the network has learned the pattern and not just memorised the examples.',
      ],
      graph: () => layOut(chain({
        dataset: { name: 'moons', samples: 300, noise: 0.1 },
        layers: [{ type: 'dense', units: 8 }, { type: 'activation', kind: 'relu' }, { type: 'dense', units: 1 }],
        loss: 'binary-cross-entropy',
        optimizer: { kind: 'adam', learningRate: 0.02 },
      })),
      allowedBlocks: [],
      training: true,
    },
  },
  {
    id: 'step-and-rewind', chapter: 0, type: 'tutorial', title: 'Step and rewind', requires: ['press-play'], final: true,
    summary: 'Stop inside a single training step, then go back in time.',
    play: {
      where: 'step-through',
      story: [
        'Training is one small step repeated many times. Here you can stop in the middle of a step.',
        'Every step has five phases, listed above the network. Visit each one, then go backwards.',
      ],
      goals: [
        { text: 'Stop in all five phases', check: { kind: 'phases-visited', count: 5 } },
        { text: 'Go back to an earlier moment', check: { kind: 'went-back' } },
      ],
      hints: [
        'The buttons are below the network. The current phase is underlined above it.',
        'Next phase moves one phase at a time. Next step skips the rest of the step, so you would miss some.',
        'Press Next phase until all five have been underlined, then press Back or drag the step slider to the left.',
      ],
      explanation: [
        'The five phases are the whole of training. Take an example, pass it forward to get a guess, measure the loss, pass the blame backward, and update the weights.',
        'Going back replays exactly the same numbers. When something breaks in a later quest, rewind to the moment before it broke and look closely.',
      ],
    },
  },

  {
    id: 'weighted-sum', chapter: 1, type: 'concept', title: 'Weighted sum', requires: ['step-and-rewind'],
    summary: 'Set the weights by hand to separate two groups.',
    play: {
      where: 'bench', mode: 'aim', start: [-1, 1, 3],
      story: [
        'This is a single neuron. It multiplies each input by a weight, adds the results together, and adds one more number, the bias.',
        'If the total is above 0 it guesses class 1, otherwise class 0. Right now it guesses class 1 almost everywhere, so half its answers are wrong.',
        'What does each of its three knobs do? Find out by making it separate the two groups.',
      ],
      goals: [
        { text: 'Get 95% of the examples right', check: { kind: 'accuracy', atLeast: 0.95 } },
      ],
      hints: [
        'The dark line between the two colours is where the total is exactly 0. You need that line to run between the groups. If you can hardly see it, the bias is pushing it away.',
        'x1 is how far right a point is, and x2 is how far up. A positive weight pushes points with a large input towards class 1.',
        'Class 1 is on the right and lower down. So make weight 1 positive and weight 2 negative, then bring the bias close to 0 to slide the line between the groups.',
      ],
      explanation: [
        'The weights turn the line, and the bias slides it. Without a bias, the line would always have to pass through the point (0, 0).',
        'A neuron can only ever draw one straight line. Larger weights make it surer of its guesses, so the colours change more sharply.',
      ],
    },
  },
  {
    id: 'how-wrong', chapter: 1, type: 'concept', title: 'How wrong?', requires: ['weighted-sum'],
    summary: 'Change a weight and watch the loss respond.',
    play: {
      where: 'bench', mode: 'valley', start: [-1, -2, 1],
      story: [
        'Counting right answers is a blunt way to measure. The loss is finer: it also counts how sure the neuron was, and being sure and wrong costs the most.',
        'Is a bigger weight always better, or is there a best value? Only weight 1 can move here, and every value you try leaves a dot.',
      ],
      goals: [
        {
          text: 'Find the weight with the lowest loss, and let go there', check: { kind: 'loss-near-lowest', within: 0.004 },
          showed: 'This is the best value for this weight, as long as the other two stay put.',
        },
        {
          text: 'Keep raising the weight until the loss has clearly climbed again', check: { kind: 'loss-past-lowest', by: 0.05 },
          showed: 'So bigger is not always better. Past the best value, the line tilts too far.',
        },
      ],
      hints: [
        'Drag weight 1 slowly to the right and watch the loss under the picture.',
        'The dots draw a shape. The lowest dot is the best value for this weight.',
        'The bottom is somewhere between 1 and 3. Let go there, then drag on towards 6.',
      ],
      explanation: [
        'The loss forms a valley, with one best value at the bottom. Look at weight 1 = 1: every example is right there, yet the loss is lower near 2, because the neuron is surer of most of its answers.',
        'Here you could try every value. A real network has thousands of weights or more, so it needs a way to know which direction is down without looking everywhere.',
      ],
    },
  },
  {
    id: 'downhill', chapter: 1, type: 'concept', title: 'Downhill', requires: ['how-wrong'],
    summary: 'Use the gradient to choose which way to move.',
    play: {
      where: 'bench', mode: 'downhill', start: [-2, 2, 1],
      story: [
        'The gradient of a knob says how the loss would change if you turned that knob up a little. Positive means the loss would rise. Negative means it would fall.',
        'In the last quest you found the bottom by trying many values. Can you tell which way is down before you move? Look at each gradient, decide, then check yourself.',
      ],
      goals: [
        {
          text: 'Lower the loss once with each knob', check: { kind: 'knobs-lowered-loss', count: 3 },
          showed: 'The sign of the gradient tells you the direction, so there is no need to search.',
        },
        {
          text: 'Let the computer repeat that move until the loss is below 0.3', check: { kind: 'stepped-below', loss: 0.3 },
          showed: 'You just trained a neuron. Pressing Train does the same thing, only faster.',
        },
      ],
      hints: [
        'Look at the sign of each gradient, + or −.',
        'You want the loss to fall, so move each knob against its sign. A wrong move does no harm: just move it back.',
        'Turn a knob up when its gradient is negative, and down when it is positive. Once each knob has a tick, use the two buttons below the table.',
      ],
      explanation: [
        'Moving every weight against its gradient is called gradient descent. It is how nearly all neural networks learn.',
        'Notice how the gradients shrink near the bottom, so the steps get smaller by themselves. How far each step goes is set by the learning rate, which is the subject of the next quest.',
      ],
    },
  },
  {
    id: 'too-much-energy', chapter: 1, type: 'challenge', title: 'Too much energy', requires: ['downhill'], final: true,
    summary: 'The loss jumps around or blows up. Find out why.',
    play: {
      where: 'editor',
      story: [
        'This is the same single neuron, now trained automatically. The two groups are easy to separate, and yet it fails.',
        'Press Train and watch the loss. Then find the setting that causes it, and fix it.',
      ],
      goals: [
        { text: 'Get training to settle: 95% of unseen examples right, and still right 50 steps later', check: { kind: 'unseen-accuracy-holds', atLeast: 0.95, steps: 50 } },
      ],
      hints: [
        'Nothing is wrong with the data or the wiring. Click each block and look at its settings.',
        'The gradient gives a direction. Something else decides how far each step goes. A step that is too long jumps right over the valley and lands higher on the other side.',
        'Click the Optimizer and lower its learning rate, for example to 0.1. Then drag the step slider back to 0 and press Train.',
      ],
      explanation: [
        'The learning rate was too high. Every step overshot the bottom of the valley and landed higher than before, so the next gradient was larger and the next jump was longer still.',
        'Too low a rate is safe but slow. In practice, people try a few values and pick the largest one that stays steady.',
      ],
      graph: () => layOut(chain({
        dataset: { name: 'groups', samples: 300, noise: 0.25 },
        layers: [{ type: 'dense', units: 1 }],
        loss: 'mse',
        optimizer: { kind: 'sgd', learningRate: 1.5 },
      })),
      allowedBlocks: [],
      training: true,
    },
  },
  {
    id: 'rolling-downhill', chapter: 1, type: 'concept', title: 'Rolling downhill', requires: ['downhill'], optional: true,
    summary: 'Add momentum and compare the path it takes.',
  },

  {
    id: 'straight-line', chapter: 2, type: 'challenge', title: 'The straight line', requires: ['too-much-energy'],
    summary: 'This network can only draw straight boundaries. Why?',
    play: {
      where: 'editor',
      story: [
        'One neuron can only draw a straight line. This network has nine of them, in two layers, so it should manage to draw a ring around the inner group.',
        'Press Train and look at the map of its guesses. More neurons did not help, and neither will adding even more. What is missing between the layers?',
      ],
      goals: [
        { text: 'Get 95% of unseen examples right', check: { kind: 'unseen-accuracy', atLeast: 0.95, on: 'circles' } },
      ],
      hints: [
        'Look at the edge between the two colours. However long it trains, it never bends.',
        'A Dense layer only multiplies and adds. Do that twice, and the result is still only multiplying and adding. Something in between has to bend the values.',
        "Add an Activation block. Drag from the first Dense's y pin to the Activation's x pin, then from the Activation's y pin to the second Dense's x pin.",
      ],
      explanation: [
        'Two Dense layers in a row can always be replaced by a single one, so the extra layer added nothing. The activation bends each value in between, and that is what makes layers worth stacking.',
        'With ReLU, each hidden neuron adds one crease. Put a few creases together and the edge can close into a ring.',
      ],
      graph: () => {
        const g = layOut(chain({
          dataset: { name: 'circles', samples: 300, noise: 0.03 },
          layers: [{ type: 'dense', units: 8 }, { type: 'dense', units: 1 }],
          loss: 'binary-cross-entropy',
          optimizer: { kind: 'adam', learningRate: 0.02 },
        }))
        // Leave room between the layers.
        return { ...g, blocks: g.blocks.map((b) => (b.position!.x > 230 ? { ...b, position: { ...b.position!, x: b.position!.x + 230 } } : b)) }
      },
      allowedBlocks: ['dense', 'activation'],
      training: true,
    },
  },
  {
    id: 'follow-the-blame', chapter: 2, type: 'concept', title: 'Follow the blame', requires: ['straight-line'],
    summary: 'Trace one gradient backwards through the network.',
    play: {
      where: 'trace',
      story: [
        'In chapter 1 the gradients were simply given to you. A weight in the first layer never touches the guess directly, so how can anyone know how much it is to blame?',
        'Work it out yourself for the marked weight. Start at the mistake and go backwards, clicking each number the blame is multiplied by.',
      ],
      goals: [
        {
          text: "Trace the blame back to the marked weight", check: { kind: 'blame-traced' },
          showed: 'A gradient is just the numbers along the path, multiplied together.',
        },
        {
          text: 'Use the gradient to lower the loss', check: { kind: 'lowered-with-gradient' },
          showed: 'The gradient predicted the change before you made it.',
        },
      ],
      hints: [
        'Go from right to left. The instructions under the network say what to look for next.',
        'The path runs from the guess to h1, and from h1 to x1. The other hidden neuron is not on it.',
        'Click, in this order: "off by", the weight between h1 and the guess, the slope of h1, and x1. Then turn the weight against the sign of its gradient.',
      ],
      explanation: [
        'This is backpropagation. A real network does the same for every weight at once, and reuses the blame it has already worked out for each neuron, so one trip backwards is enough for all of them.',
        'Notice what the slope did: it cut the blame down to a small part. That happens again at every layer it passes, which is the problem in the next quest.',
      ],
    },
  },
  {
    id: 'silent-layers', chapter: 2, type: 'challenge', title: 'The silent layers', requires: ['follow-the-blame'],
    summary: 'The first layers barely learn. Something swallows their gradients.',
    play: {
      where: 'editor',
      story: [
        'Five Dense layers are plenty for two moons, yet this network does no better than guessing.',
        'Press Train and compare the gradients below. Which layers hear almost nothing? Find what is swallowing the blame.',
      ],
      goals: [
        { text: 'Get 95% of unseen examples right', check: { kind: 'unseen-accuracy', atLeast: 0.95, on: 'moons' } },
      ],
      hints: [
        'The gradient shrinks a little more at every layer on the way back from the loss. Look at what sits between the layers.',
        'In the last quest, the blame was multiplied by the slope of the sigmoid, which is never more than 0.25. Four of those slopes together leave at most 1/256.',
        'Click each Activation block and change it from Sigmoid to ReLU or Tanh, all four of them. Then press Train.',
      ],
      explanation: [
        'This is called the vanishing gradient problem, and it held back deep networks for years. Each sigmoid multiplies the blame by a slope of at most a quarter, so the first layers hardly moved.',
        "ReLU has a slope of exactly 1 wherever it lets a value through, so blame can pass many layers without shrinking. That is a large part of why it is the usual choice.",
      ],
      graph: () => fold(chain({
        dataset: { name: 'moons', samples: 300, noise: 0.1 },
        layers: [
          ...Array.from({ length: 4 }, () => [{ type: 'dense', units: 8 } as const, { type: 'activation', kind: 'sigmoid' } as const]).flat(),
          { type: 'dense', units: 1 },
        ],
        loss: 'binary-cross-entropy',
        optimizer: { kind: 'sgd', learningRate: 0.1 },
      })),
      allowedBlocks: ['dense', 'activation'],
      training: true,
      gradients: true,
    },
  },
  {
    id: 'spiral', chapter: 2, type: 'boss', title: 'The spiral', requires: ['silent-layers'], final: true,
    summary: 'Separate two spirals, starting with nothing but the data.',
    play: {
      where: 'editor',
      story: [
        'Two spirals, wound around each other. No straight line comes close, and a single small layer is not enough either.',
        'You only get the data. The rest of the network is yours to build, with everything this chapter taught you. There is no single right answer.',
      ],
      goals: [
        {
          text: 'Build a network that can train', check: { kind: 'steps', atLeast: 1 },
          showed: 'It runs. Watch the map to see whether it is large enough for the job.',
        },
        { text: 'Get 95% of unseen examples right', check: { kind: 'unseen-accuracy', atLeast: 0.95, on: 'spirals' } },
      ],
      hints: [
        'Every network so far had the same parts: data, layers with activations between them, a loss, and an optimizer. The status line under the network says what is still missing.',
        "The last Dense needs 1 unit, because the answer is one of two classes. The Loss needs two wires: the last Dense's y, and the Dataset's target. If the map bends too little, use more units or one more layer.",
        'This works: Dense 16, ReLU, Dense 16, ReLU, Dense 1, then Loss and Optimizer. Keep the settings they start with, and train for a few hundred steps.',
      ],
      explanation: [
        'You built a deep network from scratch. The first layer draws simple creases, the next one combines them into bent shapes, and together they can follow a spiral.',
        'It got there on examples it never trained on. The next chapter is about that difference: learning a pattern, or just memorising the examples.',
      ],
      graph: () => ({
        version: 1,
        seed: 1,
        blocks: layOut(chain({
          dataset: { name: 'spirals', samples: 400, noise: 0.02 }, layers: [], loss: 'binary-cross-entropy', optimizer: {},
        })).blocks.filter((b) => b.type === 'dataset'),
        wires: [],
      }),
      allowedBlocks: ['dense', 'activation', 'loss', 'optimizer', 'probe'],
      training: true,
    },
  },
  {
    id: 'copycats', chapter: 2, type: 'challenge', title: 'Copycats', requires: ['follow-the-blame'], optional: true,
    summary: 'All weights start at zero, and the hidden ones never move.',
  },
  {
    id: 'dead-neurons', chapter: 2, type: 'challenge', title: 'Dead neurons', requires: ['follow-the-blame'], optional: true,
    summary: 'Some ReLU units give zero for every input.',
  },

  {
    id: 'hold-some-back', chapter: 3, type: 'concept', title: 'Hold some back', requires: ['spiral'],
    summary: 'Compare results on training data and on unseen data.',
  },
  {
    id: 'memorizer', chapter: 3, type: 'challenge', title: 'The memorizer', requires: ['hold-some-back'],
    summary: 'Perfect on its training data, poor on everything else.',
  },
  {
    id: 'many-answers', chapter: 3, type: 'concept', title: 'Many answers', requires: ['spiral'],
    summary: 'Use softmax to choose between several classes.',
  },
  {
    id: 'read-the-digits', chapter: 3, type: 'boss', title: 'Read the digits', requires: ['memorizer', 'many-answers'], final: true,
    summary: 'Build a network that reads handwritten digits.',
  },
  {
    id: 'squashed-twice', chapter: 3, type: 'challenge', title: 'Squashed twice', requires: ['many-answers'], optional: true,
    summary: 'It runs without errors, but learns poorly.',
  },
]

export const questById = (id: string) => QUESTS.find((q) => q.id === id)

export type QuestStatus = 'locked' | 'available' | 'coming' | 'complete'

export function statusOf(quest: Quest, completed: ReadonlySet<string>): QuestStatus {
  if (completed.has(quest.id)) return 'complete'
  if (!quest.requires.every((id) => completed.has(id))) return 'locked'
  return quest.play ? 'available' : 'coming'
}

/** A quest and everything that has to be done before it. */
export function pathTo(id: string): Set<string> {
  const path = new Set<string>()
  const waiting = [id]
  while (waiting.length) {
    const next = waiting.pop()!
    if (path.has(next)) continue
    path.add(next)
    waiting.push(...(questById(next)?.requires ?? []))
  }
  return path
}
