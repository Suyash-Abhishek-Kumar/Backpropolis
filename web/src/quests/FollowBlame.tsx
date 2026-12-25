import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Brand } from '../site/Frame'
import { num, signed, tone } from '../format'
import type { Evidence } from './check'
import { follow, gradientOf, moved, PATH, START, valueAt, type Stop } from './trace'

const NUDGE = 0.1
const HOPS: { ask: string; nudge: string; found: string }[] = [
  {
    ask: 'Blame starts at the end, with how far off the guess was. Click that number.',
    nudge: 'Look at the far right, where the guess meets the answer.',
    found: 'The guess was too high by this much.',
  },
  {
    ask: 'Now go backwards to h1. The blame is multiplied by the weight of the wire it travels along. Click that weight.',
    nudge: 'You need the wire that joins h1 to the guess.',
    found: 'A heavier wire had more say in the guess, so it carries more blame back.',
  },
  {
    ask: 'h1 bent its total with a sigmoid, so only part of the blame gets through: it is multiplied by the slope. Click it.',
    nudge: 'The slope is written under each hidden neuron. You are at h1.',
    found: 'The slope says how much h1 moves when its total does. A sigmoid never has a slope above 0.25, so most of the blame stops here.',
  },
  {
    ask: 'Last hop: the marked weight. On the way forward it multiplied one input. The blame is multiplied by the same number. Click it.',
    nudge: 'Follow the marked wire to where it starts.',
    found: 'That is the whole path.',
  },
]

type Props = { card: ReactNode; bar: ReactNode; report: (evidence: Evidence) => void }

/** Trace one weight's gradient back from the guess, then use it. */
export function FollowBlame({ card, bar, report }: Props) {
  const [hops, setHops] = useState(0)
  const [missed, setMissed] = useState(false)
  const [by, setBy] = useState(0)
  const done = hops === PATH.length
  const before = follow(START)
  const now = follow(moved(START, by))
  const gradient = gradientOf(START)
  const product = PATH.slice(0, hops).reduce((p, stop) => p * valueAt(START, stop), 1)

  const pick = (stop: Stop) => {
    if (done) return
    if (stop !== PATH[hops]) return setMissed(true)
    setMissed(false)
    setHops(hops + 1)
    if (hops + 1 === PATH.length) report({ blameTraced: true })
  }
  const nudge = (amount: number) => {
    setBy(amount)
    if (follow(moved(START, amount)).loss < before.loss) report({ loweredWithGradient: true })
  }

  return (
    <>
      <header className="toolbar"><Brand />{bar}</header>
      <div className="bench">
        <div className="panel trace">
          <h2>One example on its way through the network</h2>
          <Picture hops={hops} pick={pick} done={done} />
          <div className="trace-sum" aria-label="The gradient so far">
            {PATH.map((stop, i) => (
              <span key={stop}>
                {i > 0 && <i>×</i>}
                <b className={i < hops ? 'filled' : i === hops ? 'next' : ''}>{i < hops ? num(valueAt(START, stop)) : '?'}</b>
              </span>
            ))}
            {hops > 0 && <span><i>=</i><strong>{num(product, 3)}</strong></span>}
          </div>
          <div role="status" className="trace-story">
            {hops > 0 && !missed && <p className="dim">{HOPS[hops - 1].found}</p>}
            {missed && <p className="bad">Not that one. {HOPS[hops].nudge}</p>}
            {!done ? <p>{HOPS[hops].ask}</p> : (
              <p>The marked weight's gradient is <b>{num(gradient, 3)}</b>. So turning it up by {NUDGE} should change the loss by about {signed(gradient * NUDGE, 3)}. Which way will you turn it?</p>
            )}
          </div>
          {done && (
            <div className="trace-try">
              <div className="row">
                <button onClick={() => nudge(-NUDGE)}>Turn it down by {NUDGE}</button>
                <button onClick={() => nudge(NUDGE)}>Turn it up by {NUDGE}</button>
              </div>
              <p role="status">
                {by !== 0 && <>
                  <b className={now.loss < before.loss ? 'good' : 'bad'}>{now.loss < before.loss ? '✓ The loss fell.' : '✕ The loss rose.'}</b>{' '}
                  {num(before.loss, 3)} → {num(now.loss, 3)}. Expected {signed(gradient * by, 3)}, got {signed(now.loss - before.loss, 3)}.
                  {now.loss > before.loss && ' Try the other way.'}
                </>}
              </p>
            </div>
          )}
        </div>
        <aside>{card}</aside>
      </div>
    </>
  )
}

const X = [80, 370, 660] as const
const Y = [90, 270] as const
const MID = 180

function Picture({ hops, pick, done }: { hops: number; pick: (stop: Stop) => void; done: boolean }) {
  const f = follow(START)
  /** A number the student can click. */
  const chip = (stop: Stop, x: number, y: number, name: string, text: string, wide = 60) => {
    const at = PATH.indexOf(stop)
    const found = at >= 0 && at < hops
    return (
      <g key={stop} className={`chip ${found ? 'found' : ''}`} role="button" tabIndex={done ? -1 : 0} aria-label={name} aria-disabled={done}
        onClick={() => pick(stop)}
        onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(stop) } }}>
        <rect x={x - wide / 2} y={y - 14} width={wide} height={28} rx={6} />
        <text x={x} y={y + 5}>{text}</text>
      </g>
    )
  }
  const wire = (key: string, a: [number, number], b: [number, number], weight: number, traced: boolean) => (
    <g key={key} className={`wire ${tone(weight)} ${traced ? 'traced' : ''}`}>
      <line className="core" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={1.5 + Math.abs(weight) * 2} />
    </g>
  )
  const between = (a: number, b: number, t: number) => a + (b - a) * t

  return (
    <svg className="network trace-network" viewBox="0 0 860 370" role="group" aria-label="A network with two inputs, two hidden neurons and one guess">
      {[0, 1].flatMap((j) => [0, 1].map((i) => wire(`a${j}${i}`, [X[0], Y[i]], [X[1], Y[j]], START.first[j][i], hops > 3 && !i && !j)))}
      {[0, 1].map((j) => wire(`b${j}`, [X[1], Y[j]], [X[2], MID], START.second[j], hops > 1 && !j))}
      <line className="plain" x1={X[2] + 38} y1={MID} x2={760} y2={MID} />

      {[0, 1].map((i) => (
        <g key={i} className="node">
          <circle cx={X[0]} cy={Y[i]} r={42} />
          <text x={X[0]} y={Y[i] - 16} className="node-label">x{i + 1}</text>
          {chip(`x${i as 0 | 1}`, X[0], Y[i] + 9, `Input x${i + 1}`, num(START.x[i]))}
        </g>
      ))}
      {[0, 1].map((j) => (
        <g key={j} className="node">
          <circle cx={X[1]} cy={Y[j]} r={38} />
          <text x={X[1]} y={Y[j] - 9} className="node-label">h{j + 1}</text>
          <text x={X[1]} y={Y[j] + 12} className="node-value">{num(f.hidden[j])}</text>
          {chip(`slope${j as 0 | 1}`, X[1], Y[j] + (j ? 60 : -58), `Slope of h${j + 1}`, `slope ${num(f.slope[j])}`, 96)}
        </g>
      ))}
      <g className="node">
        <circle cx={X[2]} cy={MID} r={38} />
        <text x={X[2]} y={MID - 9} className="node-label">guess</text>
        <text x={X[2]} y={MID + 12} className="node-value">{num(f.guess)}</text>
        <text x={795} y={MID - 28} className="node-label">answer {START.answer}</text>
        {chip('off', 795, MID, 'How far off the guess is', `off by ${num(f.off)}`, 104)}
      </g>

      {[0, 1].flatMap((j) => [0, 1].map((i) => {
        const at = 0.3
        const x = between(X[0], X[1], i === j ? 0.5 : at), y = between(Y[i], Y[j], i === j ? 0.5 : at)
        const marked = !i && !j
        return (
          <g key={`${j}${i}`}>
            {marked && <text x={x} y={y - 24} className="marked">the marked weight</text>}
            <g className={marked ? 'marked-chip' : ''}>
              {chip(`first${j as 0 | 1}${i as 0 | 1}`, x, y, `Weight from x${i + 1} to h${j + 1}`, signed(START.first[j][i]))}
            </g>
          </g>
        )
      }))}
      {[0, 1].map((j) => chip(`second${j as 0 | 1}`, between(X[1], X[2], 0.5), between(Y[j], MID, 0.5), `Weight from h${j + 1} to the guess`, signed(START.second[j])))}
    </svg>
  )
}
