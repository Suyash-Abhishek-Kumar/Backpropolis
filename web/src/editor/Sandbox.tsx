import { ReactFlowProvider, useReactFlow, useViewportStore } from '@xyflow/react'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { removeBlocks, removeWires, wireId } from '../graph/edit'
import type { BlockType } from '../graph/types'
import { validate } from '../graph/validate'
import { Canvas } from './Canvas'
import { CodeView } from './CodeView'
import { Inspector, ProblemList } from './Inspector'
import { FinalTest } from './FinalTest'
import { LayerGradients } from './LayerGradients'
import { LiveWires, useLiveWires } from './LiveWires'
import { NeuronsAwake } from './NeuronsAwake'
import { Palette } from './Palette'
import { Brand } from '../site/Frame'
import { Link } from '../site/router'
import type { Evidence } from '../quests/check'
import { EditorContext, useEditor, type EditorStore } from './store'
import './editor.css'
import { hasResults, Results, TrainControls } from './TrainPanel'
import { useTraining } from './useTraining'

const NONE = {}

export type View = 'build' | 'train' | 'code'
const VIEWS: { id: View; title: string }[] = [
  { id: 'build', title: 'Build' },
  { id: 'train', title: 'Train' },
  { id: 'code', title: 'Code' },
]

export function Sandbox({ view }: { view: View }) {
  return (
    <ReactFlowProvider>
      <Editor view={view} />
    </ReactFlowProvider>
  )
}

type QuestMode = {
  /** Shown on the left of the bar. */
  bar: ReactNode
  /** Shown above the inspector. */
  card: ReactNode
  allowedBlocks: readonly BlockType[]
  training: boolean
  /** Show how large each layer's gradient is. */
  gradients?: boolean
  /** Show how often each hidden neuron reacts. */
  awake?: boolean
  /** Leave out warnings, where they would name the fault the student is looking for. */
  quiet?: boolean
  /** Offer a final test on examples kept aside. */
  finalTest?: boolean
  /** Kinds of block that can't be changed or deleted. */
  locked?: readonly BlockType[]
  onProgress: (evidence: Evidence) => void
}

/** The same editor, limited to what a quest needs. */
export function QuestEditor({ store, ...quest }: QuestMode & { store: EditorStore }) {
  return (
    <EditorContext value={store}>
      <ReactFlowProvider>
        <Editor quest={quest} />
      </ReactFlowProvider>
    </EditorContext>
  )
}

function Editor({ quest, view }: { quest?: QuestMode; view?: View }) {
  const { graph, past, future, notice, selection, apply, undo, redo, select, notify } = useEditor()
  const quiet = quest?.quiet
  const validation = useMemo(() => {
    const all = validate(graph)
    return quiet ? { ...all, problems: all.problems.filter((p) => p.level === 'error') } : all
  }, [graph, quiet])
  const training = useTraining(graph, validation.ok)
  const flow = useReactFlow()
  const showTraining = quest ? quest.training : view === 'train'
  const live = useLiveWires(graph, validation.order, training, showTraining)
  const code = view === 'code'
  const palette = quest ? quest.allowedBlocks.length > 0 : view === 'build'
  // Quests keep the charts away until there is something to see.
  const charts = !!quest && showTraining && hasResults(training) && training.status!.reached > 0

  // The canvas changes size when training or its charts appear. Once it has, frame the network again.
  const size = useViewportStore((state) => `${state.width} ${state.height}`)
  const shape = `${showTraining} ${charts}`
  const framed = useRef({ shape, size })
  useEffect(() => {
    const was = framed.current
    if (was.shape === shape) was.size = size
    else if (was.size !== size) {
      framed.current = { shape, size }
      void flow.fitView({ padding: '40px', maxZoom: 1 })
    }
  }, [shape, size, flow])

  // Tell the quest what has happened. Old results don't count for a new network.
  const report = quest?.onProgress
  const { stale, status, measurements, tested, awake } = training
  useEffect(() => {
    report?.(stale ? { graph } : { graph, reached: status?.reached, measurements, testAccuracy: tested?.accuracy, awake })
  }, [report, graph, stale, status, measurements, tested, awake])
  // Where the student stopped. Steps that only fly past while dragging don't count.
  const at = status && !status.playing && !stale ? status.step : null
  useEffect(() => {
    if (!report || at === null) return
    const timer = setTimeout(() => report({ graph, measurements, stoppedAt: at }), 500)
    return () => clearTimeout(timer)
  }, [report, graph, measurements, at])
  // Ask the worker for the numbers inside the selected block.
  const inspected = selection?.kind === 'block' ? selection.id : null
  const { inspect } = training
  useEffect(() => inspect(inspected), [inspected]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keys: delete the selection, undo and redo, space to train or pause.
  const locked = quest?.locked
  const latest = useRef({ graph, selection, training, locked, showTraining })
  latest.current = { graph, selection, training, locked, showTraining }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, select, textarea')) return
      const { graph, selection, training, locked, showTraining } = latest.current
      const command = e.metaKey || e.ctrlKey
      if (command && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) redo()
        else undo()
      } else if (command && e.key.toLowerCase() === 'y') {
        redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && !command) {
        if (selection.kind === 'block') {
          const type = graph.blocks.find((b) => b.id === selection.id)?.type
          if (type && locked?.includes(type)) return
          apply(removeBlocks(graph, [selection.id]))
        } else apply(removeWires(graph, graph.wires.filter((w) => wireId(w) === selection.id)))
        select(null)
      } else if (e.key === ' ' && showTraining && !el.closest('button, a') && training.status && training.phase === 'ready' && !training.stale) {
        if (training.status.playing) training.pause()
        else if (!training.status.diverged) training.play('normal')
      } else {
        return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [apply, redo, select, undo])

  const layout = ['sandbox', palette ? 'has-palette' : '', view === 'train' ? 'wide-side' : ''].join(' ')
  const inspector = <Inspector graph={graph} validation={validation} peek={training.peek} wires={training.stale ? NONE : training.wires} locked={locked} />
  return (
    <div className={layout}>
      <header className="toolbar">
        <Brand />
        {quest ? quest.bar : <>
          <Link className="crumb" to="/sandbox">‹ Networks</Link>
          <nav className="tabs" aria-label="Your network">
            {VIEWS.map((v) => <Link key={v.id} to={`/sandbox/${v.id}`} aria-current={v.id === view ? 'page' : undefined}>{v.title}</Link>)}
          </nav>
        </>}
        <span className="history">
          <button onClick={undo} disabled={!past.length} title="Ctrl or ⌘ + Z">Undo</button>
          <button onClick={redo} disabled={!future.length} title="Ctrl or ⌘ + Shift + Z">Redo</button>
        </span>
        {notice && (
          <p className="notice" role="alert">
            {notice} <button className="link" onClick={() => notify(null)} aria-label="Dismiss">✕</button>
          </p>
        )}
      </header>
      <p className="small-screen">Building needs a wider screen, such as a laptop's.</p>
      {palette && <Palette allowed={quest?.allowedBlocks} />}
      {/* The canvas stays in place behind the code, so its zoom and position are kept. */}
      {code && <CodeView graph={graph} validation={validation} />}
      <LiveWires value={live}>
        <Canvas hidden={code} graph={graph} validation={validation} probes={training.stale ? NONE : training.probes} />
      </LiveWires>
      <div className="side">
        {/* Once taken, the test result goes on top, where it can be seen. */}
        {quest?.finalTest && training.tested && <FinalTest training={training} />}
        {quest?.card}
        {quest?.gradients && !training.stale && training.layers.length > 0 &&
          <LayerGradients layers={training.layers} />}
        {quest?.awake && !training.stale && training.awake.length > 0 && <NeuronsAwake shares={training.awake} />}
        {quest?.finalTest && !training.tested && <FinalTest training={training} />}
        {view === 'train'
          // One thing at a time: the results, or the block that was clicked.
          ? selection
            ? <><button className="back" onClick={() => select(null)}>‹ Back to the results</button>{inspector}</>
            : <Results training={training} graph={graph} tall />
          : (!quest || selection) && inspector}
        {(showTraining || view) && validation.problems.length > 0 && (
          <section className="problems-panel" aria-label="Problems">
            <h2>Problems <span className="dim small">{validation.problems.length}</span></h2>
            <ProblemList problems={validation.problems} onPick={(p) =>
              select(p.block ? { kind: 'block', id: p.block } : { kind: 'wire', id: wireId(p.wire!) })} />
          </section>
        )}
      </div>
      {showTraining && (
        <div className="train">
          <TrainControls training={training} validation={validation} advice={!quest} />
          {charts && <Results training={training} graph={graph} />}
        </div>
      )}
    </div>
  )
}
