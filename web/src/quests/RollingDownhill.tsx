import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { num } from '../format'
import { Brand } from '../site/Frame'
import type { Evidence } from './check'
import { distance, furthestPast, HOME, LOWEST, PAST, RATE, read, ring, roll, START, STEPS, type Spot } from './rolling'

const FIRST = 0.3
const EVERY = 70
const RINGS = [0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2]

// Weight 2 runs to the right and weight 1 upwards, both at the same scale, so distances look right.
const SCALE = 52
const LEFT = -7.2, RIGHT = 6.6, LOW = -2.2, HIGH = 2.9
const W = (RIGHT - LEFT) * SCALE, H = (HIGH - LOW) * SCALE
const px = (s: Spot) => (s[1] - LEFT) * SCALE
const py = (s: Spot) => (HIGH - s[0]) * SCALE
const line = (spots: readonly Spot[]) => spots.map((s, i) => `${i ? 'L' : 'M'}${px(s).toFixed(1)} ${py(s).toFixed(1)}`).join('')

type Props = { card: ReactNode; bar: ReactNode; report: (evidence: Evidence) => void }

/** The same start and learning rate, with and without momentum. */
export function RollingDownhill({ card, bar, report }: Props) {
  const [momentum, setMomentum] = useState(FIRST)
  /** Steps shown so far. Null before the first roll and after changing the momentum. */
  const [step, setStep] = useState<number | null>(null)
  const [tried, setTried] = useState<readonly number[]>([])
  const plain = useMemo(() => roll(0), [])
  const heavy = useMemo(() => roll(momentum), [momentum])
  const rings = useMemo(() => {
    const lowest = read(LOWEST).loss
    return RINGS.map((above) => `${line(ring(lowest + above))}Z`)
  }, [])
  const rolling = step !== null && step < STEPS

  const start = () => setStep(matchMedia('(prefers-reduced-motion: reduce)').matches ? STEPS : 0)
  useEffect(() => {
    if (step === null) return
    if (step < STEPS) {
      const timer = setTimeout(() => setStep(step + 1), EVERY)
      return () => clearTimeout(timer)
    }
    setTried((t) => (t.includes(momentum) ? t : [...t, momentum].sort((a, b) => a - b)))
    report({ rolledTo: distance(heavy[STEPS]), rolledPast: furthestPast(heavy) })
  }, [step, momentum, heavy, report])

  const shown = step ?? 0
  const limit: Spot = [LOWEST[0], LOWEST[1] - PAST]
  return (
    <>
      <header className="toolbar"><Brand />{bar}</header>
      <div className="bench">
        <div className="panel rolling">
          <h2>The loss for two weights, from above</h2>
          <svg className="hill" viewBox={`0 0 ${W} ${H}`} role="img"
            aria-label={`A long, narrow valley. After ${shown} steps, plain steps are ${num(distance(plain[shown]), 1)} from the lowest point, and with momentum it is ${num(distance(heavy[shown]), 1)}.`}>
            {rings.map((d) => <path key={d} className="ring" d={d} />)}
            <line className="limit" x1={px(limit)} x2={px(limit)} y1={0} y2={H} />
            <text className="axis" x={px(limit) - 8} y={18} textAnchor="end">too far</text>
            <circle className="home" cx={px(LOWEST)} cy={py(LOWEST)} r={HOME * SCALE} />
            <path className="cross" d={`M${px(LOWEST) - 6} ${py(LOWEST)}h12m-6 -6v12`} />
            <text className="axis" x={W - 8} y={H - 8} textAnchor="end">weight 2 →</text>
            <text className="axis" x={8} y={18}>↑ weight 1</text>
            <path className="path plain-path" d={line(plain.slice(0, shown + 1))} />
            <path className="path heavy-path" d={line(heavy.slice(0, shown + 1))} />
            <circle className="plain-ball" cx={px(plain[shown])} cy={py(plain[shown])} r={7} />
            <circle className="heavy-ball" cx={px(heavy[shown])} cy={py(heavy[shown])} r={9} />
            {step === null && <text className="axis" x={px(START)} y={py(START) + 26} textAnchor="middle">start</text>}
          </svg>
          <ul className="legend rolling-legend">
            <li><i className="plain-key" />Plain steps</li>
            <li><i className="heavy-key" />With momentum</li>
          </ul>
          <div className="row rolling-controls">
            <label className="knob">
              <span>Momentum</span>
              <input type="range" min={0} max={0.95} step={0.05} value={momentum} disabled={rolling}
                onChange={(e) => { setMomentum(Number(e.target.value)); setStep(null) }} />
              <output>{num(momentum, 2)}</output>
            </label>
            <button className="primary" disabled={rolling} onClick={start}>{rolling ? `Step ${step} of ${STEPS}` : `Roll ${STEPS} steps`}</button>
          </div>
          <p className="dim">Each move = {num(momentum, 2)} × the last move − {RATE} × the gradient{momentum === 0 && '. With no momentum, that is a plain step'}</p>
          {tried.length > 0 && (
            <table className="slopes">
              <thead><tr><th>Momentum</th><th>Finished this far from the lowest point</th><th>Rolled past it by</th></tr></thead>
              <tbody>
                {[0, ...tried.filter((m) => m > 0)].map((m) => {
                  const path = roll(m), end = distance(path[STEPS]), past = furthestPast(path)
                  return (
                    <tr key={m}>
                      <th scope="row">{m === 0 ? 'None (plain steps)' : num(m, 2)}</th>
                      <td>{num(end, 1)} {end <= HOME && <span className="good">✓ in the circle</span>}</td>
                      <td>{num(past, 1)} {past >= PAST && <span className="good">✓ beyond the line</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        <aside>{card}</aside>
      </div>
    </>
  )
}
