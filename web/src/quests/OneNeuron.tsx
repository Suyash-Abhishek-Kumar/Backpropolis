import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Brand } from '../site/Frame'
import { num, signed, tone } from '../format'
import { Legend, Picture } from '../viz/Picture'
import { Bench, KNOBS, stepped, type Knobs, type Reading } from './bench'
import type { Evidence } from './check'
import type { BenchPlay } from './quests'

const REACH = 6
/** The left end for "How wrong?". Further left the loss is so high that the valley looks flat. */
const VALLEY_FROM = -2
const NUDGE = 0.5
const RATE = 1
const REPEATS = 10

type Props = { play: BenchPlay; card: ReactNode; bar: ReactNode; report: (evidence: Evidence) => void; passed: boolean }

/** A single neuron, worked by hand: turn its knobs and watch what it draws. */
export function OneNeuron({ play, card, bar, report, passed }: Props) {
  const bench = useMemo(() => new Bench(), [])
  const [knobs, setKnobs] = useState<Knobs>(play.start)
  const [shown, setShown] = useState(0)
  const reading = useMemo(() => bench.read(knobs), [bench, knobs])
  const view = useMemo(() => bench.view(knobs), [bench, knobs])
  const example = bench.example(shown, knobs)
  const set = (i: number, v: number) => setKnobs((k) => k.map((old, j) => (j === i ? v : old)) as unknown as Knobs)

  return (
    <>
      <header className="toolbar"><Brand />{bar}</header>
      <div className="bench">
        <div className="panel bench-main">
          <div className="bench-plane">
            <h2>What it would guess everywhere</h2>
            <Picture picture={bench.picture} view={view} />
            <Legend picture={bench.picture} classes={2} />
            <p className="bench-score">
              {play.mode === 'aim'
                ? <><b>{Math.round(reading.accuracy * 1000) / 10}%</b> right</>
                : <>Loss <b>{num(reading.loss, 3)}</b> <span className="dim">and {Math.round(reading.accuracy * 1000) / 10}% right</span></>}
            </p>
          </div>
          <div className="bench-work">
            <Diagram knobs={knobs} example={play.mode === 'aim' ? example : null} />
            {play.mode === 'aim' && <Aim bench={bench} knobs={knobs} set={set} report={report} />}
            {play.mode === 'valley' && <Valley bench={bench} knobs={knobs} set={set} report={report} start={play.start} reveal={passed} />}
            {play.mode === 'downhill' && <Downhill bench={bench} knobs={knobs} reading={reading} setKnobs={setKnobs} report={report} />}
          </div>
          {play.mode === 'aim' && (
            <div className="bench-sum">
              <h2>One example, step by step</h2>
              <p className="sum">
                {num(example.x1)} × {paren(knobs[0])} + {num(example.x2)} × {paren(knobs[1])} + {paren(knobs[2])} = <b>{num(example.sum)}</b>
              </p>
              <p>
                {example.sum > 0 ? 'Above 0, so it guesses class 1.' : 'Not above 0, so it guesses class 0.'}{' '}
                {(example.sum > 0 ? 1 : 0) === example.answer ? '✓ Right.' : `✕ Wrong: the answer is ${example.answer}.`}
              </p>
              <button onClick={() => setShown(shown + 1)}>Another example</button>
            </div>
          )}
        </div>
        <aside>{card}</aside>
      </div>
    </>
  )
}

const paren = (v: number) => (v < 0 ? `(${num(v)})` : num(v))

function Diagram({ knobs, example }: { knobs: Knobs; example: ReturnType<Bench['example']> | null }) {
  const inputs = [
    { name: 'x1', y: 34, value: example?.x1 }, { name: 'x2', y: 110, value: example?.x2 }, { name: 'bias', y: 186, value: undefined },
  ]
  return (
    <svg className="network bench-diagram" viewBox="0 0 520 220" role="img"
      aria-label={`One neuron: weight 1 is ${num(knobs[0])}, weight 2 is ${num(knobs[1])}, bias is ${num(knobs[2])}`}>
      {inputs.map((n, i) => {
        const lx = 60 + 190 * 0.5, ly = n.y + (110 - n.y) * 0.5
        return (
          <g key={n.name} className={`wire ${tone(knobs[i])}`}>
            <line className="core" x1={60} y1={n.y} x2={250} y2={110} strokeWidth={1 + Math.min(1, Math.abs(knobs[i]) / 4) * 7} />
            <rect className="tag" x={lx - 28} y={ly - 11} width={56} height={22} rx={5} />
            <text className="tag-text" x={lx} y={ly + 5}>{signed(knobs[i])}</text>
          </g>
        )
      })}
      <line className="plain" x1={280} y1={110} x2={420} y2={110} />
      {inputs.map((n) => (
        <g key={n.name} className="node">
          <circle cx={60} cy={n.y} r={29} />
          <text x={60} y={n.value === undefined ? n.y + 4 : n.y - 7} className="node-label">{n.name}</text>
          {n.value !== undefined && <text x={60} y={n.y + 12} className="node-value">{num(n.value)}</text>}
        </g>
      ))}
      <g className="node">
        <circle cx={270} cy={110} r={36} />
        <text x={270} y={example ? 101 : 114} className="node-label">add up</text>
        {example && <text x={270} y={122} className="node-value">{num(example.sum)}</text>}
      </g>
      <g className="node">
        <circle cx={440} cy={110} r={36} />
        <text x={440} y={example ? 101 : 114} className="node-label">guess</text>
        {example && <text x={440} y={122} className="node-value">{num(example.guess)}</text>}
      </g>
    </svg>
  )
}

/** `onSettle` fires once the handle is let go, so dragging past an answer doesn't count. */
export function Slider({ label, value, min = -REACH, onMove, onSettle }: { label: string; value: number; min?: number; onMove: (v: number) => void; onSettle: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const settle = useRef(onSettle)
  settle.current = onSettle
  useEffect(() => {
    // React's onChange is the browser's "input" event. This is the real "change".
    const el = ref.current!
    const on = () => settle.current()
    el.addEventListener('change', on)
    return () => el.removeEventListener('change', on)
  }, [])
  return (
    <label className="knob">
      <span>{label}</span>
      <input ref={ref} type="range" min={min} max={REACH} step={0.1} value={value} onChange={(e) => onMove(Number(e.target.value))} />
      <output>{signed(value, 1)}</output>
    </label>
  )
}

type Common = { bench: Bench; knobs: Knobs; report: (evidence: Evidence) => void }

function Aim({ bench, knobs, set, report }: Common & { set: (i: number, v: number) => void }) {
  const settle = () => report({ accuracy: bench.read(knobs).accuracy })
  return (
    <div className="knobs">
      {KNOBS.map((name, i) => <Slider key={name} label={name} value={knobs[i]} onMove={(v) => set(i, v)} onSettle={settle} />)}
    </div>
  )
}

function Valley({ bench, knobs, set, report, start, reveal }: Common & { set: (i: number, v: number) => void; start: Knobs; reveal: boolean }) {
  const curve = useMemo(() => bench.valley(start, 0, REACH).filter((c) => c.at >= VALLEY_FROM), [bench, start])
  const lowest = curve.reduce((a, b) => (b.loss < a.loss ? b : a))
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([start[0]]))
  const move = (v: number) => {
    set(0, v)
    setSeen((s) => new Set(s).add(v))
  }
  const settle = () => {
    const above = bench.read(knobs).loss - lowest.loss
    report({ lossAboveLowest: above, lossPastLowest: knobs[0] > lowest.at ? above : 0 })
  }
  const W = 520, H = 200, left = 40, bottom = 34
  const top = Math.max(...curve.map((c) => c.loss))
  const x = (at: number) => left + ((at - VALLEY_FROM) / (REACH - VALLEY_FROM)) * (W - left - 10)
  const y = (loss: number) => 8 + (1 - loss / top) * (H - bottom - 8)
  const now = bench.read(knobs).loss
  const best = curve.filter((c) => seen.has(c.at)).reduce((a, b) => (b.loss < a.loss ? b : a))
  return (
    <>
      <div className="knobs">
        <Slider label="weight 1" value={knobs[0]} min={VALLEY_FROM} onMove={move} onSettle={settle} />
        <p className="dim small">Lowest loss so far: {num(best.loss, 3)}, at weight 1 = {num(best.at, 1)}</p>
      </div>
      <svg className="valley" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Loss for each value of weight 1 you have tried. Now ${num(now, 3)}`}>
        <line className="gridline" x1={left} x2={W - 10} y1={y(0)} y2={y(0)} />
        {[VALLEY_FROM, 0, 2, 4, REACH].map((v) => <text key={v} className="axis" x={x(v)} y={H - 18} textAnchor="middle">{num(v, 0)}</text>)}
        <text className="axis" x={x(2)} y={H - 3} textAnchor="middle">weight 1</text>
        <text className="axis" x={left - 6} y={14} textAnchor="end">loss</text>
        <text className="axis" x={left - 6} y={y(0) + 4} textAnchor="end">0</text>
        {reveal && <path className="loss-line" d={curve.map((c, i) => `${i ? 'L' : 'M'}${x(c.at).toFixed(1)} ${y(c.loss).toFixed(1)}`).join('')} />}
        {curve.filter((c) => seen.has(c.at)).map((c) => <circle key={c.at} className="tried" cx={x(c.at)} cy={y(c.loss)} r={3} />)}
        <circle className="cursor-dot" cx={x(knobs[0])} cy={y(now)} r={6} />
      </svg>
    </>
  )
}

/** Says why a move by hand went the way it did. */
function explain(name: string, gradient: number, by: number, lower: boolean): string {
  const way = by > 0 ? 'up' : 'down'
  if (gradient * by < 0) {
    return lower
      ? `The gradient of ${name} was ${gradient < 0 ? 'negative' : 'positive'}, so turning it ${way} lowered the loss.`
      : `Turning ${name} ${way} was the right direction, but ${NUDGE} was too far. It jumped over the bottom.`
  }
  return `The gradient of ${name} was ${gradient < 0 ? 'negative' : 'positive'}, so turning it ${way} raised the loss. Try the other way.`
}

function Downhill({ knobs, bench, reading, setKnobs, report }: Common & { reading: Reading; setKnobs: (k: Knobs) => void }) {
  const [lowered, setLowered] = useState<ReadonlySet<number>>(() => new Set())
  const [last, setLast] = useState<{ text: string; lower: boolean; change: string } | null>(null)
  const [left, setLeft] = useState(0)
  const ready = lowered.size === KNOBS.length

  const go = useCallback((next: Knobs) => {
    const after = bench.read(next).loss
    setKnobs(next)
    return { after, lower: after < reading.loss, change: `Loss ${num(reading.loss, 3)} → ${num(after, 3)}.` }
  }, [bench, reading, setKnobs])

  const nudge = (i: number, by: number) => {
    const { lower, change } = go(knobs.map((k, j) => (j === i ? k + by : k)) as unknown as Knobs)
    const now = lower ? new Set(lowered).add(i) : lowered
    setLowered(now)
    setLast({ lower, change, text: explain(KNOBS[i], reading.gradient[i], by, lower) })
    report({ knobsLowered: now.size })
  }

  const all = useCallback(() => {
    const { after, lower, change } = go(stepped(knobs, reading.gradient, RATE))
    setLast({ lower, change, text: 'All three moved, and the ones with larger gradients moved further.' })
    report({ lossAfterStep: after })
  }, [go, knobs, reading, report])

  // Slow enough to see the line turn.
  useEffect(() => {
    if (!left) return
    const timer = setTimeout(() => { all(); setLeft(left - 1) }, 200)
    return () => clearTimeout(timer)
  }, [left, all])

  return (
    <>
      <table className="slopes">
        <thead><tr><th>Knob</th><th>Value</th><th>Gradient</th><th>Move it</th><th>Lowered the loss</th></tr></thead>
        <tbody>
          {KNOBS.map((name, i) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{num(knobs[i])}</td>
              <td className={`gradient ${tone(reading.gradient[i])}`}>{signed(reading.gradient[i])}</td>
              <td>
                <button aria-label={`${name} down`} disabled={left > 0} onClick={() => nudge(i, -NUDGE)}>− {NUDGE}</button>{' '}
                <button aria-label={`${name} up`} disabled={left > 0} onClick={() => nudge(i, NUDGE)}>+ {NUDGE}</button>
              </td>
              <td className="good">{lowered.has(i) ? '✓' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row bench-step">
        <button disabled={!ready || left > 0} onClick={all}>Move all three against their gradients</button>
        <button disabled={!ready || left > 0} onClick={() => setLeft(REPEATS)}>Repeat {REPEATS} times</button>
        {!ready && <span className="dim small">Unlocks once each knob has lowered the loss.</span>}
      </div>
      <p role="status" className="bench-feedback">
        {last ? <><b className={last.lower ? 'good' : 'bad'}>{last.lower ? '✓ Downhill.' : '✕ Uphill.'}</b> {last.change} {last.text}</>
          : 'Pick a knob, look at its gradient, and decide which way to move it.'}
      </p>
    </>
  )
}
