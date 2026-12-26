import { useEffect, useReducer, useRef, useState } from 'react'
import { trainingKey } from '../graph/edit'
import type { BlockOf, Graph } from '../graph/types'
import type { FromWorker, Info, LayerGradient, Peek, Reading, Speed, Status, TestResult, ToWorker, View, WireReading } from '../engine/protocol'
import type { Measurement } from '../engine/session'

export type Training = {
  phase: 'waiting' | 'loading' | 'ready' | 'error'
  /** True while the graph has changed but the worker hasn't caught up. */
  stale: boolean
  message: string | null
  info: Info | null
  status: Status | null
  measurements: readonly Measurement[]
  view: View | null
  probes: Record<string, Reading>
  wires: Record<string, WireReading>
  layers: readonly LayerGradient[]
  /** How often each neuron of the first Activation block reacts. */
  awake: readonly number[]
  peek: Peek | null
  /** The last final test of this network. */
  tested: TestResult | null
  play: (speed: Speed) => void
  pause: () => void
  step: () => void
  goTo: (step: number) => void
  /** Measure on the test examples. */
  test: () => void
  /** Ask for the numbers inside a block, or stop asking. */
  inspect: (block: string | null) => void
}

/**
 * Keeps a background worker training the graph. Editing the network starts
 * training again; changing only the learning rate, momentum or weight decay
 * carries on from the current step.
 */
export function useTraining(graph: Graph, valid: boolean): Training {
  const worker = useRef<Worker>(null)
  const run = useRef(0)
  const loaded = useRef<{ full: string; live: string } | null>(null)
  const measurements = useRef<Measurement[]>([])
  const [state, setState] = useState<Omit<Training, 'play' | 'pause' | 'step' | 'goTo' | 'test' | 'inspect' | 'measurements' | 'stale'>>({
    phase: 'waiting', message: null, info: null, status: null, view: null, probes: {}, wires: {}, layers: [], awake: [], peek: null, tested: null,
  })
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const send = (message: ToWorker) => worker.current?.postMessage(message)

  useEffect(() => {
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data
      if (m.run !== run.current) return
      if (m.type === 'loading') setState((s) => ({ ...s, phase: 'loading', message: m.message }))
      else if (m.type === 'ready') setState((s) => ({ ...s, phase: 'ready', message: null, info: m.info }))
      else if (m.type === 'error') setState((s) => ({ ...s, phase: s.info ? s.phase : 'error', message: m.message }))
      else if (m.type === 'tested') setState((s) => ({ ...s, tested: m.result }))
      else {
        const list = measurements.current
        list.length = Math.min(list.length, m.status.measurementsFrom)
        list.push(...m.status.measurements)
        setState((s) => ({
          ...s,
          status: m.status,
          view: m.status.view ?? s.view,
          probes: m.status.probes ?? s.probes,
          wires: m.status.wires ?? s.wires,
          layers: m.status.layers ?? s.layers,
          awake: m.status.awake ?? s.awake,
          peek: m.status.peek ?? s.peek,
        }))
        redraw()
      }
    }
    w.onerror = () => setState((s) => ({ ...s, phase: 'error', message: 'Training stopped because of an internal error.' }))
    return () => w.terminate()
  }, [])

  useEffect(() => {
    if (!valid) {
      if (loaded.current) {
        send({ type: 'pause' })
        loaded.current = null
      }
      setState((s) => ({ ...s, phase: 'waiting', message: null }))
      return
    }
    // Wait a moment, so typing "64" doesn't start training twice.
    const timer = setTimeout(() => {
      const full = trainingKey(graph)
      const live = trainingKey(graph, true)
      const was = loaded.current
      if (was?.full === full) return
      loaded.current = { full, live }
      if (was?.live === live) {
        const { learningRate, momentum, weightDecay } = (graph.blocks.find((b) => b.type === 'optimizer') as BlockOf<'optimizer'>).settings
        send({ type: 'change', settings: { learningRate, momentum, weightDecay } })
        return
      }
      run.current++
      measurements.current = []
      setState({ phase: 'loading', message: 'Building the network…', info: null, status: null, view: null, probes: {}, wires: {}, layers: [], awake: [], peek: null, tested: null })
      send({ type: 'load', run: run.current, graph, mnistUrl: new URL(`${import.meta.env.BASE_URL}data/mnist-6000.bin`, location.origin).href })
    }, 200)
    return () => clearTimeout(timer)
  }, [graph, valid])

  const stale = !valid || loaded.current?.live !== trainingKey(graph, true)
  return {
    ...state,
    stale,
    measurements: measurements.current,
    play: (speed) => send({ type: 'play', speed }),
    pause: () => send({ type: 'pause' }),
    step: () => send({ type: 'step' }),
    goTo: (step) => send({ type: 'goTo', step }),
    test: () => send({ type: 'test' }),
    inspect: (block) => send({ type: 'inspect', block }),
  }
}
