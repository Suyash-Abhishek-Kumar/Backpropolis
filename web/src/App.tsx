import { useEffect, useReducer, useRef, useState } from 'react'
import { Boundary, LossChart } from './Charts'
import { PHASES, Session } from './engine/session'
import { Inspector, PhaseStory } from './Explain'
import { layersOf } from './layers'
import { NetworkView, type Selection } from './NetworkView'
import { isSolved, PRESETS } from './presets'

const SPEEDS = [
  { name: 'Phase by phase', every: 1500, steps: 0 },
  { name: 'Step by step', every: 120, steps: 1 },
  { name: 'Fast', every: 30, steps: 5 },
]

const FIRST: Selection = { kind: 'wire', layer: 1, from: 0, to: 0 }

export function App() {
  const [presetId, setPresetId] = useState(PRESETS[0].id)
  const preset = PRESETS.find((p) => p.id === presetId)!
  const sessionRef = useRef<Session>(null)
  sessionRef.current ??= new Session(PRESETS[0].graph(PRESETS[0].firstSeed))
  const session = sessionRef.current
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(0)
  const [selected, setSelected] = useState<Selection>(FIRST)
  const running = playing && SPEEDS[speed].steps > 0
  const solved = isSolved(session)
  const layers = layersOf(session)
  const rate = session.liveRate
  const right = session.measured.validation?.accuracy

  useEffect(() => {
    if (!playing) return
    const { every, steps } = SPEEDS[speed]
    // Stop once on the step that first solves it, then let the user carry on.
    let wasSolved = isSolved(sessionRef.current!)
    const timer = setInterval(() => {
      const s = sessionRef.current!
      let alive = steps > 0 || s.nextPhase()
      for (let i = 0; i < steps && alive; i++) {
        alive = s.nextStep()
        if (!wasSolved && isSolved(s)) break
      }
      if (!alive || (!wasSolved && isSolved(s))) setPlaying(false)
      wasSolved = isSolved(s)
      redraw()
    }, every)
    return () => clearInterval(timer)
  }, [playing, speed])

  // Any manual move stops playback first.
  const move = (action: () => void) => {
    setPlaying(false)
    action()
    redraw()
  }
  const restart = (seed: number) =>
    move(() => {
      const next = new Session(preset.graph(seed))
      next.change({ learningRate: rate })
      sessionRef.current = next
    })
  const open = (id: string) =>
    move(() => {
      setPresetId(id)
      setSelected(FIRST)
      const next = PRESETS.find((p) => p.id === id)!
      sessionRef.current = new Session(next.graph(next.firstSeed))
    })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // Leave keys alone while a control that uses them has focus.
      if (el.closest('input, select') || (e.key === ' ' && el.closest('button'))) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const s = sessionRef.current!
      if (e.key === ' ') setPlaying((p) => !p)
      else if (e.key === 'ArrowRight') move(() => (e.shiftKey ? s.nextStep() : s.nextPhase()))
      else if (e.key === 'ArrowLeft') move(() => s.previousPhase())
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <header>
        <h1>Backpropolis</h1>
        <label className="task">
          Problem
          <select value={presetId} onChange={(e) => open(e.target.value)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <span className="dim">{preset.task}</span>
        <span className={`badge ${solved ? 'solved' : session.diverged ? 'failed' : ''}`} role="status">
          {session.diverged ? '✕ Training blew up. Rewind and lower the learning rate'
            : `${solved ? '✓ Solved' : 'Not solved yet'}${right != null ? `: ${Math.round(right * 100)}% of unseen points right` : solved ? ': all four guesses are right' : ''}`}
        </span>
      </header>

      <main>
        <div className="left">
        <div className="stage">
          <ol className="phases">
            {PHASES.map((name, i) => (
              <li key={name} className={!running && i === session.phase ? 'on' : ''} aria-current={!running && i === session.phase ? 'step' : undefined}>
                {i + 1}. {name}
              </li>
            ))}
          </ol>
          <NetworkView session={session} layers={layers} running={running} selected={selected} onSelect={setSelected} />
        </div>

      <div className="controls">
        <button onClick={() => move(() => session.previousPhase())} disabled={session.step === 0 && session.phase === 0}>◀ Back</button>
        <button className="primary" onClick={() => move(() => session.nextPhase())}>Next phase ▶</button>
        <button onClick={() => move(() => session.nextStep())}>Next step ▶▶</button>
        <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <label>
          Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        </label>
        <label className="grow">
          <span>Step {session.step}</span>
          <input type="range" aria-label="Rewind to step" min={0} max={Math.max(1, session.reached)} value={session.step}
            onChange={(e) => move(() => session.goTo(Number(e.target.value)))} />
        </label>
        <label>
          Learning rate <output>{rate.toFixed(preset.rate.step < 0.01 ? 3 : 2)}</output>
          <input type="range" {...preset.rate} value={rate}
            onChange={(e) => { session.change({ learningRate: Number(e.target.value) }); redraw() }} />
        </label>
        <button onClick={() => restart(session.graph.seed)}>Restart</button>
        <button onClick={() => restart(session.graph.seed + 1)}>New random start</button>
      </div>

      <div className="results">
        <LossChart measurements={session.measurements} now={session.measured} />
        <Boundary session={session} labelled={!!preset.labelled} running={running} />
      </div>
        </div>
        <aside>
          <PhaseStory session={session} layers={layers} running={running} />
          <Inspector session={session} layers={layers} selected={selected} running={running} />
        </aside>
      </main>
      <footer className="dim small">Space: play or pause. → next phase. ← back. Shift + →: next step. Blue is negative, orange is positive, thicker is larger.</footer>
    </div>
  )
}
