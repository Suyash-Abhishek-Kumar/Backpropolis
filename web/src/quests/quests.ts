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
      /** Offer a final test on examples kept aside. */
      finalTest?: boolean
      /** Kinds of block that can't be changed or deleted. */
      locked?: BlockType[]
    }
  /** One example in a tiny network, to follow backwards. */
  | { where: 'trace' }
  /** Three scores to turn into probabilities. */
  | { where: 'softmax' }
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

/** Big enough to learn 60 or 75 noisy examples by heart. */
const memorizer = (seed: number, dataset: { samples: number; noise: number }) => fold(chain({
  seed,
  // Few examples to learn from, and plenty to check on, so the unseen result is not down to luck.
  dataset: { name: 'moons', validation: 0.6, test: 0.1, ...dataset },
  layers: [
    { type: 'dense', units: 64 }, { type: 'activation', kind: 'relu' },
    { type: 'dense', units: 64 }, { type: 'activation', kind: 'relu' },
    { type: 'dense', units: 1 },
  ],
  loss: 'binary-cross-entropy',
  optimizer: { kind: 'adam', learningRate: 0.01 },
}))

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
    play: {
      where: 'editor',
      story: [
        'So far you have trusted the result on unseen examples. What do those examples tell you that the training examples can\'t?',
        'This large network gets only 60 noisy examples to learn from. In the chart, the solid line is the loss on those. The dashed line is the loss on 120 examples it never trains on.',
      ],
      goals: [
        {
          text: 'Train until it gets every training example right', check: { kind: 'training-accuracy', atLeast: 1 },
          showed: 'Perfect on what it has seen, but not on what it hasn\'t. Look at where the dashed line went.',
        },
        {
          text: 'Rewind to the moment you would keep, where it was best on unseen examples',
          check: { kind: 'stopped-at-best', within: 1.1, climbed: 1.5 },
          showed: 'After this point it was learning the noise, not the pattern.',
        },
      ],
      hints: [
        'Press Train and keep going, even when the dashed line starts to climb. The status next to the chart shows the score on the training examples.',
        'The dashed line falls at first and then rises. The best moment is at its lowest point.',
        'Drag the step slider back until the marker on the chart sits at the lowest part of the dashed line, and let go.',
      ],
      explanation: [
        'Once the easy pattern was learned, the only way to lower the training loss was to memorise the odd examples. That made the network worse on new ones, which is called overfitting.',
        'Stopping at the best moment is called early stopping. It only works because some examples were held back to check on.',
      ],
      graph: () => memorizer(12, { samples: 200, noise: 0.25 }),
      allowedBlocks: [],
      training: true,
      locked: ['dataset'],
    },
  },
  {
    id: 'memorizer', chapter: 3, type: 'challenge', title: 'The memorizer', requires: ['hold-some-back'],
    summary: 'Perfect on its training data, poor on everything else.',
    play: {
      where: 'editor',
      story: [
        'This network memorises too. This time, stopping early is not allowed: it has to train for 1,000 steps and still do well on unseen examples.',
        'You can\'t get more data, so change the network or the way it learns. How do you make memorising harder than finding the pattern? There are several ways.',
      ],
      goals: [
        { text: 'After 1,000 steps, have a loss below 0.5 on unseen examples', check: { kind: 'unseen-loss-after', steps: 1000, below: 0.5 } },
      ],
      hints: [
        'Train it as it is first, on Fast. The gap between the solid and the dashed line is the memorising.',
        'Memorising takes spare room, large weights, or neurons that rely on each other. Take any one of these away.',
        'Any of these works: give both large Dense blocks 8 units, or set the Optimizer\'s weight decay to 0.01, or put a Dropout block with 0.5 after each Activation.',
      ],
      explanation: [
        'A smaller network has no room to memorise. Weight decay keeps pulling the weights towards 0, so only useful ones stay large. Dropout silences random neurons, so none can depend on a single partner. All of these are called regularization.',
        'More data would help as well, and is often the best cure when you can get it.',
      ],
      graph: () => memorizer(3, { samples: 250, noise: 0.3 }),
      allowedBlocks: ['dense', 'activation', 'dropout'],
      training: true,
      locked: ['dataset'],
    },
  },
  {
    id: 'many-answers', chapter: 3, type: 'concept', title: 'Many answers', requires: ['spiral'],
    summary: 'Use softmax to choose between several classes.',
    play: {
      where: 'softmax',
      story: [
        'Until now there were two classes, so one number was enough. With three, the network gives each class its own score, and softmax turns the scores into probabilities.',
        'The picture shows a cat, but the network leans towards dog. Move the scores and watch how the 100% is shared out.',
      ],
      goals: [
        {
          text: 'Make it 90% sure of the right answer', check: { kind: 'sure-of-right', atLeast: 0.9 },
          showed: 'The probabilities always add up to 100%, so one can only rise if the others fall.',
        },
        {
          text: 'Change all three scores, but end with the same three probabilities', check: { kind: 'shifted-scores' },
          showed: 'Only the differences between the scores matter, not the scores themselves.',
        },
      ],
      hints: [
        'Two things make the cat more likely: a higher score for cat, or lower scores for the others.',
        'For the second goal, look at how far apart the scores are, not at how large they are.',
        'Set cat to 5 and leave the others. Then lower all three scores by the same amount, such as 1.',
      ],
      explanation: [
        'Softmax raises e to each score, which makes every number positive, and then divides by the total. Adding the same amount to every score multiplies them all equally, so nothing changes.',
        'The loss for several classes, cross-entropy, is −ln of the right answer\'s probability. In the editor, the Cross-entropy loss applies softmax by itself, so the last Dense block only has to give one score for each class.',
      ],
    },
  },
  {
    id: 'read-the-digits', chapter: 3, type: 'boss', title: 'Read the digits', requires: ['memorizer', 'many-answers'], final: true,
    summary: 'Build a network that reads handwritten digits.',
    play: {
      where: 'editor',
      story: [
        'These are real handwritten digits. Each picture is 28 × 28 pixels, so the network gets 784 numbers and has to choose between ten answers.',
        'Build it from nothing but the data. When you are happy with it, take the final test: 1,000 digits that nothing in your work has touched.',
      ],
      goals: [
        {
          text: 'Get 90% of unseen digits right', check: { kind: 'unseen-accuracy', atLeast: 0.9, on: 'mnist' },
          showed: 'You used this score to make choices, so it is no longer a fair judge. That is what the final test is for.',
        },
        { text: 'Score at least 88% on the final test', check: { kind: 'test-accuracy', atLeast: 0.88 } },
      ],
      hints: [
        'The parts are the same as for the spiral. What changes is the number of answers, and with it the last Dense block and the loss.',
        'Ten classes need ten scores, so the last Dense has 10 units, and the Loss has to be Cross-entropy. One hidden layer is enough if it has plenty of units.',
        'This works: Dense 64, ReLU, Dense 10, then Loss set to Cross-entropy, then Optimizer with a learning rate of 0.003. Train on Fast for about 400 steps, then take the final test.',
      ],
      explanation: [
        'You built a network that reads handwriting, and tested it honestly. Look at the ones it misread: some would give a person trouble too.',
        'You know every part of it now: weighted sums, activations, loss, gradients, backpropagation, and how to tell learning from memorising. Much larger networks are built from the same ideas.',
      ],
      graph: () => ({
        version: 1,
        seed: 1,
        blocks: layOut(chain({
          dataset: { name: 'mnist', samples: 5000, batchSize: 32 }, layers: [], loss: 'cross-entropy', optimizer: {},
        })).blocks.filter((b) => b.type === 'dataset'),
        wires: [],
      }),
      allowedBlocks: ['dense', 'activation', 'dropout', 'loss', 'optimizer', 'probe'],
      training: true,
      finalTest: true,
      locked: ['dataset'],
    },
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
