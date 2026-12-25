import { useMemo, useRef, useState } from 'react'
import { pictureOf } from '../editor/preview'
import { STARTERS, type Starter } from '../editor/starters'
import { sandboxStore } from '../editor/store'
import { DATASETS } from '../graph/blocks'
import { fromFile, toFile } from '../graph/file'
import type { Graph } from '../graph/types'
import { Picture } from '../viz/Picture'
import { download } from './download'
import { go, Link } from './router'

const SEVEN = ['............', '..########..', '..########..', '........##..', '.......##...', '......##....', '......##....', '.....##.....', '.....##.....', '....##......', '....##......', '............']

/** Where the sandbox starts: carry on, or pick a network. */
export function Networks() {
  const graph = sandboxStore.getState().graph
  const [problem, setProblem] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const use = (next: Graph) => {
    const { apply, select, notify } = sandboxStore.getState()
    apply(next)
    select(null)
    notify('Undo brings back the network you had before.')
    go('/sandbox/build')
  }
  const open = async (chosen: File | undefined) => {
    if (!chosen) return
    try {
      use(fromFile(await chosen.text()))
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <main className="wide page">
      <h1>Sandbox</h1>
      <section className="yours">
        <Thumbnail graph={graph} />
        <div>
          <h2>Your network</h2>
          <p className="dim">{describe(graph)}. It is kept in this browser.</p>
          <div className="row">
            <Link className="button primary" to="/sandbox/build">Keep building</Link>
            <button onClick={() => download('network.backpropolis.json', toFile(graph), 'application/json')}>Save to file</button>
            <button onClick={() => file.current?.click()}>Open a file…</button>
            <input ref={file} type="file" accept=".json,application/json" hidden
              onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {problem && <p role="alert" className="bad">{problem}</p>}
        </div>
      </section>
      <h2>Or start from one of these</h2>
      <ul className="starters">
        {STARTERS.map((s) => <Card key={s.id} starter={s} onPick={use} />)}
      </ul>
    </main>
  )
}

function Card({ starter, onPick }: { starter: Starter; onPick: (graph: Graph) => void }) {
  const graph = useMemo(() => starter.graph(), [starter])
  return (
    <li>
      <button onClick={() => onPick(starter.graph())}>
        <Thumbnail graph={graph} />
        <strong>{starter.title}</strong>
        <span className="dim">{starter.about}</span>
      </button>
    </li>
  )
}

const datasetOf = (graph: Graph) => {
  const b = graph.blocks.find((b) => b.type === 'dataset')
  return b?.type === 'dataset' ? b.settings : null
}

function describe(graph: Graph) {
  const data = datasetOf(graph)
  const count = `${graph.blocks.length} block${graph.blocks.length === 1 ? '' : 's'}`
  return data ? `${DATASETS[data.name]?.title ?? 'Unknown data'}, ${count}` : count
}

function Thumbnail({ graph }: { graph: Graph }) {
  const data = datasetOf(graph)
  const picture = useMemo(() => (data ? pictureOf(data, graph.seed) : null), [data, graph.seed])
  return (
    <span className="thumbnail" aria-hidden>
      {picture ? <Picture picture={picture} view={null} />
        : data ? <svg viewBox="0 0 12 12" shapeRendering="crispEdges">{SEVEN.flatMap((row, y) => [...row].map((c, x) => c === '#' && <rect key={`${x} ${y}`} x={x} y={y} width="1.02" height="1.02" />))}</svg>
          : <svg viewBox="0 0 12 12"><path d="M6 4v4M4 6h4" stroke="var(--dim)" strokeWidth="0.5" /></svg>}
    </span>
  )
}
