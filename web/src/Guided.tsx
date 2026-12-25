import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { Builder } from './Builder'
import { Boundary, LossChart } from './Charts'
import { PHASES, Session } from './engine/session'
import { Inspector, PhaseStory } from './Explain'
import { loadHidden, sameHidden, saveHidden, type Hidden } from './hidden'
import { layersOf } from './layers'
import { NetworkView, type Selection } from './NetworkView'
import { isSolved, PRESETS, type Preset } from './presets'

const SPEEDS = [
  { name: 'Phase by phase', every: 1500, steps: 0 },
  { name: 'Step by step', every: 120, steps: 1 },
  { name: 'Fast', every: 30, steps: 5 },
]

/** The first wire into the second layer, or into the only one. */
const firstWire = (hidden: readonly Hidden[]): Selection => ({ kind: 'wire', layer: Math.min(1, hidden.length), from: 0, to: 0 })

const SUGGESTED = { preset: PRESETS[0], hidden: PRESETS[0].hidden }

/** The network from the last visit, if there was one. */
function lastVisit(): { preset: Preset; hidden: Hidden[] } {
  const saved = loadHidden()
  const preset = PRESETS.find((p) => p.id === saved?.problem)
  return saved && preset ? { preset, hidden: saved.hidden } : SUGGESTED
}

/** Where the student is in training. */
export type Moment = { step: number; phase: number; playing: boolean; /** A new run, rather than a move in this one. */ restarted: boolean }

/** `card` and `onMoment` are for quests played on this page. */
export function Guided({ card, onMoment }: { card?: ReactNode; onMoment?: (moment: Moment) => void }) {
  // Quests always start from the same network, and leave the student's own alone.
  const quest = !!card
  const [{ preset, hidden }, setDesign] = useState(() => (quest ? SUGGESTED : lastVisit()))
  const sessionRef = useRef<Session>(null)
  sessionRef.current ??= new Session(preset.graph(preset.firstSeed, hidden))
  const session = sessionRef.current
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(0)
  const [setup, setSetup] = useState(false)
  const [selected, setSelected] = useState<Selection>(() => firstWire(hidden))
  const running = playing && SPEEDS[speed].steps > 0
  const solved = isSolved(session)
  const layers = layersOf(session)
  const rate = session.liveRate
  const right = session.measured.validation?.accuracy

  const { step, phase } = session
  const reported = useRef(session)
  useEffect(() => {
    onMoment?.({ step, phase, playing, restarted: reported.current !== session })
    reported.current = session
  }, [onMoment, session, step, phase, playing])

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
      const next = new Session(preset.graph(seed, hidden))
      next.change({ learningRate: rate })
      sessionRef.current = next
    })
  const suggested = sameHidden(hidden, preset.hidden)
  const build = (next: Preset, layers: Hidden[]) =>
    move(() => {
      const fresh = new Session(next.graph(next.firstSeed, layers))
      // Reshaping the network keeps the learning rate. A new problem brings its own.
      if (next === preset) fresh.change({ learningRate: rate })
      sessionRef.current = fresh
      setSelected(firstWire(layers))
      setDesign({ preset: next, hidden: layers })
      if (!quest) saveHidden({ problem: next.id, hidden: layers })
    })
  // A network the student built moves with them to the next problem.
  const open = (id: string) => {
    const next = PRESETS.find((p) => p.id === id)!
    build(next, suggested ? next.hidden : hidden)
  }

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
    <div className={`app ${quest ? '' : 'watch'}`}>
      <header>
        {!quest && <h1>Watch it learn</h1>}
        <label className="task">
          Problem
          <select value={preset.id} onChange={(e) => open(e.target.value)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <span className="dim">{preset.task}</span>
        <span className={`badge ${solved ? 'solved' : session.diverged ? 'failed' : ''}`} role="status">
          {session.diverged ? '✕ Training blew up. Rewind and lower the learning rate'
            : `${solved ? '✓ Solved' : 'Not solved yet'}${right != null ? `: ${Math.round(right * 100)}% of unseen points right` : solved ? ': all four guesses are right' : ''}`}
        </span>
        {!quest && <button className="setup-toggle" aria-expanded={setup} onClick={() => setSetup(!setup)}>Change the network</button>}
      </header>
      {setup && (
        <div className="setup panel">
          <Builder hidden={hidden} suggested={suggested} onChange={(next) => build(preset, next)} onReset={() => build(preset, preset.hidden)} />
          <div className="controls">
        <label>
          Learning rate <output>{rate.toFixed(preset.rate.step < 0.01 ? 3 : 2)}</output>
          <input type="range" {...preset.rate} value={rate}
            onChange={(e) => { session.change({ learningRate: Number(e.target.value) }); redraw() }} />
        </label>
        <button onClick={() => restart(session.graph.seed)}>Restart</button>
        <button onClick={() => restart(session.graph.seed + 1)}>New random start</button>
          </div>
        </div>
      )}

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
      </div>

      <div className="results">
        <LossChart measurements={session.measurements} now={session.measured} />
        <Boundary session={session} labelled={!!preset.labelled} running={running} />
      </div>
        </div>
        <aside className={card ? 'with-card' : undefined}>
          {card}
          <PhaseStory session={session} layers={layers} running={running} />
          <Inspector session={session} layers={layers} selected={selected} running={running} />
        </aside>
      </main>
      <footer className="dim small">Space: play or pause. → next phase. ← back. Shift + →: next step. Blue is negative, orange is positive, thicker is larger.</footer>
    </div>
  )
}
