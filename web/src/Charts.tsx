import { useEffect, useRef } from 'react'
import { forward, SAMPLES, type Params } from './engine/xor'
import { num } from './format'

const NEG = [90, 169, 255]
const MID = [30, 33, 39]
const POS = [255, 159, 67]
const GRID = 56
// The plane shown runs a little past the four corner points.
const LO = -0.4
const SPAN = 1.8

export function Boundary({ params, active }: { params: Params; active: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    const image = ctx.createImageData(GRID, GRID)
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        const x = [LO + (SPAN * (col + 0.5)) / GRID, LO + SPAN * (1 - (row + 0.5) / GRID)]
        const g = forward(params, x).guess * 2 - 1
        const end = g < 0 ? NEG : POS
        const k = Math.abs(g) * 0.75
        for (let c = 0; c < 3; c++) image.data[(row * GRID + col) * 4 + c] = MID[c] + (end[c] - MID[c]) * k
        image.data[(row * GRID + col) * 4 + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)
  }, [params])
  const pos = (v: number) => ((v - LO) / SPAN) * 100

  return (
    <section className="panel chart">
      <h2>What it would guess everywhere</h2>
      <div className="boundary">
        <canvas ref={ref} width={GRID} height={GRID} />
        <svg viewBox="0 0 100 100" role="img" aria-label="Guesses across all input values, with the four examples marked">
          {SAMPLES.map((s, i) => {
            const cx = pos(s.x[0])
            const cy = 100 - pos(s.x[1])
            return (
              <g key={i} className={i === active ? 'active' : ''}>
                {s.target ? <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} className="one" /> : <circle cx={cx} cy={cy} r={4} className="zero" />}
                <text x={cx} y={cy + (s.x[1] ? -6.5 : 10.5)}>{num(forward(params, s.x).guess)}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className="legend"><span className="key square" /> should be 1 <span className="key round" /> should be 0</p>
    </section>
  )
}

export function LossChart({ losses, step }: { losses: number[]; step: number }) {
  const W = 520
  const H = 180
  const left = 34
  const bottom = 22
  const top = Math.max(0.8, ...losses)
  const span = Math.max(40, losses.length - 1)
  const x = (s: number) => left + (s / span) * (W - left - 10)
  const y = (v: number) => 8 + (1 - v / top) * (H - bottom - 8)
  // Draw at most about 500 points, however long the run is.
  const every = Math.ceil(losses.length / 500)
  const path = losses
    .map((v, s) => [s, v])
    .filter(([s]) => s % every === 0 || s === losses.length - 1)
    .map(([s, v], i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(v).toFixed(1)}`)
    .join('')
  return (
    <section className="panel chart">
      <h2>Average loss <span className="dim">now {num(losses[step], 3)}</span></h2>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average loss by step, now ${num(losses[step], 3)}`}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line className="gridline" x1={left} x2={W - 10} y1={y(v)} y2={y(v)} />
            <text className="axis" x={left - 6} y={y(v) + 4} textAnchor="end">{v.toFixed(1)}</text>
          </g>
        ))}
        <text className="axis" x={left} y={H - 4}>0</text>
        <text className="axis" x={W - 10} y={H - 4} textAnchor="end">step {span}</text>
        <path className="loss-line" d={path} />
        <line className="cursor" x1={x(step)} x2={x(step)} y1={8} y2={H - bottom} />
        <circle className="cursor-dot" cx={x(step)} cy={y(losses[step])} r={4} />
      </svg>
    </section>
  )
}
