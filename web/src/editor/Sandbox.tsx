import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useEffect, useMemo, useRef } from 'react'
import { removeBlocks, removeWires, wireId } from '../graph/edit'
import { fromFile, toFile } from '../graph/file'
import type { Graph } from '../graph/types'
import { validate } from '../graph/validate'
import { Canvas } from './Canvas'
import { Inspector, ProblemList } from './Inspector'
import { Palette } from './Palette'
import { STARTERS } from './starters'
import { useEditor } from './store'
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

function Editor() {
  const { graph, past, future, notice, selection, apply, undo, redo, select, notify } = useEditor()
  const validation = useMemo(() => validate(graph), [graph])
  const training = useTraining(graph, validation.ok)
  const flow = useReactFlow()
  const fileInput = useRef<HTMLInputElement>(null)

  /** Replace the whole network. Undo brings the old one back. */
  const replace = (next: Graph) => {
    apply(next)
    select(null)
    // Wait for the new blocks to be measured before framing them.
    setTimeout(() => flow.fitView({ padding: 0.2, maxZoom: 1 }), 50)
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
  const latest = useRef({ graph, selection, training })
  latest.current = { graph, selection, training }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, select, textarea')) return
      const { graph, selection, training } = latest.current
      const command = e.metaKey || e.ctrlKey
      if (command && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) redo()
        else undo()
      } else if (command && e.key.toLowerCase() === 'y') {
        redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && !command) {
        if (selection.kind === 'block') apply(removeBlocks(graph, [selection.id]))
        else apply(removeWires(graph, graph.wires.filter((w) => wireId(w) === selection.id)))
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
    <div className="sandbox">
      <div className="toolbar">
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
        <span className="divider" />
        <button onClick={undo} disabled={!past.length} title="Ctrl or ⌘ + Z">Undo</button>
        <button onClick={redo} disabled={!future.length} title="Ctrl or ⌘ + Shift + Z">Redo</button>
        {notice && (
          <p className="notice" role="alert">
            {notice} <button className="link" onClick={() => notify(null)} aria-label="Dismiss">✕</button>
          </p>
        )}
      </div>
      <Palette />
      <Canvas graph={graph} validation={validation} probes={training.stale ? NO_PROBES : training.probes} />
      <div className="side">
        <Inspector graph={graph} validation={validation} peek={training.peek} />
        {validation.problems.length > 0 && (
          <section className="problems-panel" aria-label="Problems">
            <h2>Problems <span className="dim small">{validation.problems.length}</span></h2>
            <ProblemList problems={validation.problems} onPick={(p) =>
              select(p.block ? { kind: 'block', id: p.block } : { kind: 'wire', id: wireId(p.wire!) })} />
          </section>
        )}
      </div>
      <TrainPanel training={training} graph={graph} validation={validation} />
    </div>
  )
}
