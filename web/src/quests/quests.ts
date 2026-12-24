// The quests themselves. This file is data: a new quest should rarely need new
// code. `goals` is missing on quests that are on the map but not built yet.
import { chain } from '../graph/build'
import type { BlockType, Graph } from '../graph/types'
import { layOut } from '../editor/starters'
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
    }
  /** The step-through page, which can stop inside a single step. */
  | { where: 'step-through' }
)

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
  },
  {
    id: 'how-wrong', chapter: 1, type: 'concept', title: 'How wrong?', requires: ['weighted-sum'],
    summary: 'Change a weight and watch the loss respond.',
  },
  {
    id: 'downhill', chapter: 1, type: 'concept', title: 'Downhill', requires: ['how-wrong'],
    summary: 'Use the gradient to choose which way to move.',
  },
  {
    id: 'too-much-energy', chapter: 1, type: 'challenge', title: 'Too much energy', requires: ['downhill'], final: true,
    summary: 'The loss jumps around or blows up. Find out why.',
  },
  {
    id: 'rolling-downhill', chapter: 1, type: 'concept', title: 'Rolling downhill', requires: ['downhill'], optional: true,
    summary: 'Add momentum and compare the path it takes.',
  },

  {
    id: 'straight-line', chapter: 2, type: 'challenge', title: 'The straight line', requires: ['too-much-energy'],
    summary: 'This network can only draw straight boundaries. Why?',
  },
  {
    id: 'follow-the-blame', chapter: 2, type: 'concept', title: 'Follow the blame', requires: ['straight-line'],
    summary: 'Trace one gradient backwards through the network.',
  },
  {
    id: 'silent-layers', chapter: 2, type: 'challenge', title: 'The silent layers', requires: ['follow-the-blame'],
    summary: 'The first layers barely learn. Something swallows their gradients.',
  },
  {
    id: 'spiral', chapter: 2, type: 'boss', title: 'The spiral', requires: ['silent-layers'], final: true,
    summary: 'Separate two spirals, starting from an empty canvas.',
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
