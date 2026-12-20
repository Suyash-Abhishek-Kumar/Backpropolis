import { useEffect, useReducer, useRef, useState } from 'react'
import { Boundary, LossChart } from './Charts'
import { isSolved, PHASES, sampleIndex, Session } from './engine/xor'
import { Inspector, PhaseStory } from './Explain'
import { NetworkView, type Selection } from './NetworkView'

const SPEEDS = [
  { name: 'Phase by phase', every: 1500, steps: 0 },
  { name: 'Step by step', every: 120, steps: 1 },
  { name: 'Fast', every: 30, steps: 5 },
]

export function App() {
  const sessionRef = useRef<Session>(null)
  sessionRef.current ??= new Session(1)
  const session = sessionRef.current
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(0)
  const [selected, setSelected] = useState<Selection>({ kind: 'outWire', hidden: 0 })
  const running = playing && SPEEDS[speed].steps > 0
  const solved = isSolved(session.current)

  useEffect(() => {
    if (!playing) return
    const { every, steps } = SPEEDS[speed]
    // Stop once on the step that first solves it, then let the user carry on.
    let wasSolved = isSolved(sessionRef.current!.current)
    const timer = setInterval(() => {
      const s = sessionRef.current!
      if (steps === 0) s.nextPhase()
      for (let i = 0; i < steps; i++) {
        s.nextStep()
        if (!wasSolved && isSolved(s.current)) break
      }
      if (!wasSolved && isSolved(s.current)) setPlaying(false)
      wasSolved = isSolved(s.current)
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
      const next = new Session(seed)
      next.learningRate = session.learningRate
      sessionRef.current = next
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
        <span className="dim">Prototype: teach a tiny network XOR (1 when the inputs differ, 0 when they match)</span>
        <span className={`badge ${solved ? 'solved' : ''}`} role="status">{solved ? '✓ Solved: all four guesses are right' : 'Not solved yet'}</span>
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
          <NetworkView session={session} running={running} selected={selected} onSelect={setSelected} />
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
          <input type="range" aria-label="Rewind to step" min={0} max={Math.max(1, session.history.length - 1)} value={session.step}
            onChange={(e) => move(() => session.goTo(Number(e.target.value)))} />
        </label>
        <label>
          Learning rate <output>{session.learningRate.toFixed(2)}</output>
          <input type="range" min={0.05} max={2} step={0.05} value={session.learningRate}
            onChange={(e) => { session.learningRate = Number(e.target.value); redraw() }} />
        </label>
        <button onClick={() => restart(session.seed)}>Restart</button>
        <button onClick={() => restart(session.seed + 1)}>New random start</button>
      </div>

      <div className="results">
        <LossChart losses={session.losses} step={session.phase === 4 ? session.step + 1 : session.step} />
        <Boundary params={session.current} active={running ? null : sampleIndex(session.seed, session.step)} />
      </div>
        </div>
        <aside>
          <PhaseStory session={session} running={running} />
          <Inspector session={session} selected={selected} running={running} />
        </aside>
      </main>
      <footer className="dim small">Space: play or pause. → next phase. ← back. Shift + →: next step. Blue is negative, orange is positive, thicker is larger.</footer>
    </div>
  )
}
