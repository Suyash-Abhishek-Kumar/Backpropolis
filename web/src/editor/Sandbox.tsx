import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { removeBlocks, removeWires, wireId } from '../graph/edit'
import { fromFile, toFile } from '../graph/file'
import type { BlockType, Graph } from '../graph/types'
import { validate } from '../graph/validate'
import { Canvas } from './Canvas'
import { CodeView } from './CodeView'
import { Inspector, ProblemList } from './Inspector'
import { FinalTest } from './FinalTest'
import { LayerGradients } from './LayerGradients'
import { Palette } from './Palette'
import { STARTERS } from './starters'
import type { Evidence } from '../quests/check'
import { EditorContext, useEditor, type EditorStore } from './store'
import './editor.css'
import { TrainPanel } from './TrainPanel'
import { useTraining } from './useTraining'

const NO_PROBES = {}

export function Sandbox() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  )
}

type QuestMode = {
  /** Shown instead of the sandbox's file buttons. */
  bar: ReactNode
  /** Shown above the inspector. */
  card: ReactNode
  allowedBlocks: readonly BlockType[]
  training: boolean
  /** Show how large each layer's gradient is. */
  gradients?: boolean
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

function Editor({ quest }: { quest?: QuestMode }) {
  const { graph, past, future, notice, selection, apply, undo, redo, select, notify } = useEditor()
  const validation = useMemo(() => validate(graph), [graph])
  const training = useTraining(graph, validation.ok)
  const flow = useReactFlow()
  const showTraining = quest?.training ?? true
  const [code, setCode] = useState(false)

  // Tell the quest what has happened. Old results don't count for a new network.
  const report = quest?.onProgress
  const { stale, status, measurements, tested } = training
  useEffect(() => {
    report?.(stale ? { graph } : { graph, reached: status?.reached, measurements, testAccuracy: tested?.accuracy })
  }, [report, graph, stale, status, measurements, tested])
  // Where the student stopped. Steps that only fly past while dragging don't count.
  const at = status && !status.playing && !stale ? status.step : null
  useEffect(() => {
    if (!report || at === null) return
    const timer = setTimeout(() => report({ graph, measurements, stoppedAt: at }), 500)
    return () => clearTimeout(timer)
  }, [report, graph, measurements, at])
  const fileInput = useRef<HTMLInputElement>(null)

  /** Replace the whole network. Undo brings the old one back. */
  const replace = (next: Graph) => {
    apply(next)
    select(null)
    // Wait for the new blocks to be measured before framing them.
    setTimeout(() => flow.fitView({ padding: '40px', maxZoom: 1 }), 50)
  }

  const save = () => {
    const url = URL.createObjectURL(new Blob([toFile(graph)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'network.backpropolis.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const open = async (file: File | undefined) => {
    if (!file) return
    try {
      replace(fromFile(await file.text()))
      notify(`Opened ${file.name}.`)
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e))
    }
  }

  // Ask the worker for the numbers inside the selected block.
  const inspected = selection?.kind === 'block' ? selection.id : null
  const { inspect } = training
  useEffect(() => inspect(inspected), [inspected]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keys: delete the selection, undo and redo, space to train or pause.
  const locked = quest?.locked
  const latest = useRef({ graph, selection, training, locked })
  latest.current = { graph, selection, training, locked }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, select, textarea')) return
      const { graph, selection, training, locked } = latest.current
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
      } else if (e.key === ' ' && !el.closest('button') && training.status && training.phase === 'ready' && !training.stale) {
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

  return (
    <div className={`sandbox ${showTraining ? '' : 'no-training'} ${code || (quest && !quest.allowedBlocks.length) ? 'no-palette' : ''}`}>
      <div className="toolbar">
        {quest ? quest.bar : <>
        <div className="views" role="group" aria-label="View">
          <button aria-pressed={!code} onClick={() => setCode(false)}>Graph</button>
          <button aria-pressed={code} onClick={() => setCode(true)}>Code</button>
        </div>
        <label>
          <span className="dim">New</span>
          <select value="" aria-label="Start from" onChange={(e) => {
            const starter = STARTERS.find((s) => s.id === e.target.value)
            if (starter) replace(starter.graph())
          }}>
            <option value="" disabled>Start from…</option>
            {STARTERS.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </label>
        <button onClick={() => fileInput.current?.click()}>Open…</button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden
          onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        <button onClick={save}>Save to file</button>
        </>}
        <span className="divider" />
        <button onClick={undo} disabled={!past.length} title="Ctrl or ⌘ + Z">Undo</button>
        <button onClick={redo} disabled={!future.length} title="Ctrl or ⌘ + Shift + Z">Redo</button>
        {notice && (
          <p className="notice" role="alert">
            {notice} <button className="link" onClick={() => notify(null)} aria-label="Dismiss">✕</button>
          </p>
        )}
      </div>
      {!code && (!quest || quest.allowedBlocks.length > 0) && <Palette allowed={quest?.allowedBlocks} />}
      {/* The canvas stays in place behind the code, so its zoom and position are kept. */}
      {code && <CodeView graph={graph} validation={validation} />}
      <Canvas hidden={code} graph={graph} validation={validation} probes={training.stale ? NO_PROBES : training.probes} />
      <div className="side">
        {/* Once taken, the test result goes on top, where it can be seen. */}
        {quest?.finalTest && training.tested && <FinalTest training={training} />}
        {quest?.card}
        {quest?.gradients && !training.stale && training.layers.length > 0 &&
          <LayerGradients layers={training.layers} />}
        {quest?.finalTest && !training.tested && <FinalTest training={training} />}
        {(!quest || selection) && <Inspector graph={graph} validation={validation} peek={training.peek} locked={locked} />}
        {showTraining && validation.problems.length > 0 && (
          <section className="problems-panel" aria-label="Problems">
            <h2>Problems <span className="dim small">{validation.problems.length}</span></h2>
            <ProblemList problems={validation.problems} onPick={(p) =>
              select(p.block ? { kind: 'block', id: p.block } : { kind: 'wire', id: wireId(p.wire!) })} />
          </section>
        )}
      </div>
      {showTraining && <TrainPanel training={training} graph={graph} validation={validation} advice={!quest} />}
    </div>
  )
}
