import { useEffect, useMemo, useRef } from 'react'
import type { Measurement, Session } from './engine/session'
import { num } from './format'

const NEG = [90, 169, 255]
const MID = [30, 33, 39]
const POS = [255, 159, 67]
const GRID = 56

/** The 2D plane coloured by the network's guess, with the training points on top. */
export function Boundary({ session, labelled, running }: { session: Session; labelled: boolean; running: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { data } = session

  const { points, lowX, lowY, span, grid } = useMemo(() => {
    const { train, mean, spread } = data
    // Back to the original scale, before normalizing.
    const points = Array.from({ length: train.count }, (_, i) => ({
      x: train.x[i * 2] * spread[0] + mean[0],
      y: train.x[i * 2 + 1] * spread[1] + mean[1],
      one: train.y[i] === 1,
    }))
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
    const wide = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    const span = wide * (labelled ? 1.8 : 1.2)
    const lowX = (Math.min(...xs) + Math.max(...xs) - span) / 2
    const lowY = (Math.min(...ys) + Math.max(...ys) - span) / 2
    const grid = new Float64Array(GRID * GRID * 2)
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        grid[(row * GRID + col) * 2] = lowX + (span * (col + 0.5)) / GRID
        grid[(row * GRID + col) * 2 + 1] = lowY + span * (1 - (row + 0.5) / GRID)
      }
    }
    return { points, lowX, lowY, span, grid }
  }, [data, labelled])

  const weights = session.current
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    const image = ctx.createImageData(GRID, GRID)
    session.predict(grid).forEach((guess, i) => {
      const g = guess * 2 - 1
      const end = g < 0 ? NEG : POS
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = MID[c] + (end[c] - MID[c]) * Math.abs(g) * 0.75
      image.data[i * 4 + 3] = 255
    })
    ctx.putImageData(image, 0, 0)
  }, [session, weights, grid])

  const first = session.detail.batch.x
  const current = running ? -1 : points.findIndex((_, i) => data.train.x[i * 2] === first[0] && data.train.x[i * 2 + 1] === first[1])
  const order = points.map((_, i) => i).sort((a, b) => Number(a === current) - Number(b === current))
  return (
    <section className="panel chart">
      <h2>What it would guess everywhere</h2>
      <div className="boundary">
        <canvas ref={ref} width={GRID} height={GRID} />
        <svg viewBox="0 0 100 100" role="img" aria-label="Guesses across all input values, with the training points marked">
          {/* The current example is drawn last and larger, so it stands out. */}
          {order.map((i) => {
            const p = points[i]
            const cx = ((p.x - lowX) / span) * 100
            const cy = 100 - ((p.y - lowY) / span) * 100
            const active = i === current
            const size = (labelled ? 4 : 1.5) * (active && !labelled ? 2 : 1)
            return (
              <g key={i} className={active ? 'active' : ''}>
                {p.one
                  ? <rect x={cx - size * 0.88} y={cy - size * 0.88} width={size * 1.76} height={size * 1.76} className="one" />
                  : <circle cx={cx} cy={cy} r={size} className="zero" />}
                {labelled && <text x={cx} y={cy + (p.y > 0.5 ? -6.5 : 10.5)}>{num(session.predict(Float64Array.of(p.x, p.y))[0])}</text>}
              </g>
            )
          })}
        </svg>
      </div>
      <p className="legend"><span className="key square" /> should be 1 <span className="key round" /> should be 0</p>
    </section>
  )
}

export function LossChart({ measurements, now, width = 520 }: { measurements: readonly Measurement[]; now: Measurement; width?: number }) {
  const W = width
  const H = 180
  const left = 34
  const bottom = 22
  // Draw at most about 500 points, however long the run is.
  const every = Math.ceil(measurements.length / 500)
  const drawn = measurements.filter((_, i) => i % every === 0 || i === measurements.length - 1)
  const top = Math.max(0.8, ...drawn.map((m) => Math.max(m.train.loss, m.validation?.loss ?? 0)))
  const span = Math.max(40, measurements.at(-1)!.step)
  const x = (s: number) => left + (s / span) * (W - left - 10)
  const y = (v: number) => 8 + (1 - v / top) * (H - bottom - 8)
  const path = (read: (m: Measurement) => number | undefined) =>
    drawn.map((m, i) => `${i ? 'L' : 'M'}${x(m.step).toFixed(1)} ${y(read(m)!).toFixed(1)}`).join('')
  return (
    <section className="panel chart">
      <h2>
        Average loss{' '}
        <span className="dim">
          {now.validation
            ? <><span className="dash train" /> training {num(now.train.loss, 3)} <span className="dash held" /> unseen points {num(now.validation.loss, 3)}</>
            : <>now {num(now.train.loss, 3)}</>}
        </span>
      </h2>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average loss by step, now ${num(now.train.loss, 3)}`}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line className="gridline" x1={left} x2={W - 10} y1={y(v)} y2={y(v)} />
            <text className="axis" x={left - 6} y={y(v) + 4} textAnchor="end">{num(v, v >= 1000 ? 0 : 1)}</text>
          </g>
        ))}
        <text className="axis" x={left} y={H - 4}>0</text>
        <text className="axis" x={W - 10} y={H - 4} textAnchor="end">step {span}</text>
        {now.validation && <path className="loss-line held" d={path((m) => m.validation?.loss)} />}
        <path className="loss-line" d={path((m) => m.train.loss)} />
        <line className="cursor" x1={x(now.step)} x2={x(now.step)} y1={8} y2={H - bottom} />
        <circle className="cursor-dot" cx={x(now.step)} cy={y(now.train.loss)} r={4} />
      </svg>
    </section>
  )
}
