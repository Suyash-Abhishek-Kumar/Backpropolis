// Messages between the page and the training worker.
import type { Graph, OptimizerSettings, Task } from '../graph/types'
import type { LiveSettings, Measurement } from './session'

export type Speed = 'slow' | 'normal' | 'fast'

export type ToWorker =
  /** `run` numbers each load, so replies about an older network can be ignored. */
  | { type: 'load'; run: number; graph: Graph; mnistUrl: string }
  | { type: 'play'; speed: Speed }
  | { type: 'pause' }
  | { type: 'step' }
  | { type: 'goTo'; step: number }
  | { type: 'change'; settings: LiveSettings }
  /** Pause, and measure on the test examples. */
  | { type: 'test' }
  /** Which block the page is looking inside, if any. */
  | { type: 'inspect'; block: string | null }

/** What the results panel can draw. Sent once per load. */
export type Picture =
  /** Two inputs: the plane, coloured by the network's guess. Points are in the data's own units. */
  | { kind: 'plane'; low: [number, number]; span: number; grid: number; x: Float32Array; labels: Float32Array }
  /** One input and a number to predict: the guess as a line through the points. */
  | { kind: 'curve'; low: number; high: number; steps: number; x: Float32Array; y: Float32Array }
  | { kind: 'none' }

/**
 * The network's guesses for the picture. For the plane, `classes` values per
 * cell; with two classes, one value: how sure it is of class 1.
 */
export type View = { classes: number; values: Float32Array }

export type Info = {
  parameters: number
  train: number
  validation: number
  task: Task
  picture: Picture
}

export type Status = {
  step: number
  reached: number
  playing: boolean
  diverged: boolean
  settings: OptimizerSettings
  /** The client keeps the list: drop everything from this index, then add these. */
  measurementsFrom: number
  measurements: Measurement[]
  view: View | null
  /** What each Probe block sees. Null when not refreshed in this message. */
  probes: Record<string, Reading> | null
  /** What each wire carries, by wire id. Null when not refreshed in this message. */
  wires: Record<string, WireReading> | null
  /** Every Dense layer from first to last. Null when not refreshed in this message. */
  layers: LayerGradient[] | null
  /** See `neuronsAwake`. Null when not refreshed, or when the network is too large to check each time. */
  awake: number[] | null
  /** Inside the inspected block. Null when nothing is inspected or not refreshed. */
  peek: Peek | null
}

/** How the network does on the test examples, and a few digits it misread. Pixels go from 0 to 1. */
export type TestResult = { step: number; accuracy: number; mistakes: { pixels: number[]; guess: number; answer: number }[] }

/** The average size of the gradients on one Dense block's weights. */
export type LayerGradient = { block: string; size: number }

/** Counts of values in equal-width bins between `low` and `high`. */
export type Histogram = { low: number; high: number; counts: number[] }

/** What is on a wire for the first example of this step's batch. */
export type Reading =
  | { kind: 'values'; values: number[]; size: number }
  | { kind: 'target'; value: number }
  | { kind: 'loss'; value: number }

/**
 * A wire during this step, for the first example of the batch. A long list is
 * squeezed to `WIRE_VALUES` numbers with `strongest`; `size` gives the full length.
 */
export type WireReading = {
  forward: Reading
  /** How the batch loss changes with each value. Null where no gradient travels. */
  back: number[] | null
}
export const WIRE_VALUES = 48

/**
 * One block during this step, for the first example of the batch. Lists longer
 * than a few dozen numbers are cut short; `size` gives the full length.
 */
export type Peek = {
  block: string
  step: number
  input: { values: number[]; size: number } | null
  output: { values: number[]; size: number } | null
  /** How the batch loss changes with each output value. */
  blame: number[] | null
  /** The same for each input value: what this block passes back. */
  inputBlame: number[] | null
  dense?: {
    inputs: number
    units: number
    /** Row u holds unit u's weights. Null for big blocks: see the histograms. */
    weights: number[][] | null
    bias: number[] | null
    gradients: number[][] | null
    biasGradients: number[] | null
    weightSpread: Histogram
    gradientSpread: Histogram
    learns: boolean
  }
  dataset?: { raw: number[]; target: number; batch: number }
  loss?: { value: number; prediction: number[]; target: number }
  optimizer?: { gradientSize: number; learningRate: number }
}

export type FromWorker =
  | { type: 'loading'; run: number; message: string }
  | { type: 'ready'; run: number; info: Info }
  | { type: 'status'; run: number; status: Status }
  | { type: 'tested'; run: number; result: TestResult }
  | { type: 'error'; run: number; message: string }
