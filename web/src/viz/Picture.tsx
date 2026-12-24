import { useEffect, useMemo, useRef } from 'react'
import type { Picture as PictureData, View } from '../engine/protocol'

const MID = [30, 33, 39]
/** Class colours: blue, orange, green, purple, then more. Shapes repeat the meaning. */
const CLASS = [[90, 169, 255], [255, 159, 67], [126, 224, 192], [199, 146, 234], [255, 209, 102], [240, 113, 120]]
const css = (c: number[]) => `rgb(${c.join(',')})`

type Props<K extends PictureData['kind'] = PictureData['kind']> = { picture: Extract<PictureData, { kind: K }>; view: View | null; label?: string }

export function Picture({ picture, view, label }: Props) {
  if (picture.kind === 'plane') return <Plane picture={picture} view={view} label={label} />
  if (picture.kind === 'curve') return <Curve picture={picture} view={view} label={label} />
  return null
}

function Plane({ picture, view, label = "The network's guess across the plane, with the training points" }: Props<'plane'>) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { grid, low, span, x, labels } = picture

  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    const image = ctx.createImageData(grid, grid)
    for (let i = 0; i < grid * grid; i++) {
      let color = MID
      let strength = 0
      if (view?.classes === 1) {
        const p = Math.min(1, Math.max(0, view.values[i]))
        color = p < 0.5 ? CLASS[0] : CLASS[1]
        strength = Math.abs(p * 2 - 1)
      } else if (view) {
        const k = view.classes
        let best = 0
        for (let c = 1; c < k; c++) if (view.values[i * k + c] > view.values[i * k + best]) best = c
        color = CLASS[best % CLASS.length]
        strength = (view.values[i * k + best] - 1 / k) / (1 - 1 / k)
      }
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = MID[c] + (color[c] - MID[c]) * strength * 0.75
      image.data[i * 4 + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
  }, [view, grid])

  const points = useMemo(() => Array.from(labels, (label, i) => ({
    cx: ((x[i * 2] - low[0]) / span) * 100,
    cy: 100 - ((x[i * 2 + 1] - low[1]) / span) * 100,
    label,
  })), [x, labels, low, span])
  const size = points.length <= 4 ? 4 : 1.6

  return (
    <div className="plane">
      <canvas ref={ref} width={grid} height={grid} />
      <svg viewBox="0 0 100 100" role="img" aria-label={label}>
        {points.map((p, i) => <Mark key={i} {...p} size={size} />)}
      </svg>
    </div>
  )
}

/** Each class gets its own colour and shape, so colour is never the only clue. */
function Mark({ cx, cy, label, size }: { cx: number; cy: number; label: number; size: number }) {
  const fill = css(CLASS[label % CLASS.length])
  const shape = label % 3
  if (shape === 0) return <circle cx={cx} cy={cy} r={size} fill={fill} />
  if (shape === 1) return <rect x={cx - size * 0.88} y={cy - size * 0.88} width={size * 1.76} height={size * 1.76} fill={fill} />
  const s = size * 1.3
  return <path d={`M${cx} ${cy - s}L${cx + s} ${cy + s * 0.8}L${cx - s} ${cy + s * 0.8}Z`} fill={fill} />
}

function Curve({ picture, view, label = "The training points, and the network's guess as a line" }: Props<'curve'>) {
  const { low, high, steps, x, y } = picture
  const values = view?.values
  const all = [...y, ...(values ?? [])].filter(Number.isFinite)
  const bottom = Math.min(...all), top = Math.max(...all)
  const pad = (top - bottom) * 0.1 || 1
  const px = (v: number) => ((v - low) / (high - low || 1)) * 100
  const py = (v: number) => 100 - ((v - bottom + pad) / (top - bottom + 2 * pad)) * 100
  const line = values && Array.from(values, (v, i) => `${i ? 'L' : 'M'}${px(low + ((high - low) * i) / (steps - 1)).toFixed(2)} ${py(v).toFixed(2)}`).join('')
  return (
    <div className="plane">
      <svg viewBox="0 0 100 100" role="img" aria-label={label}>
        <rect width="100" height="100" fill={css(MID)} />
        {Array.from(x, (v, i) => <circle key={i} cx={px(v)} cy={py(y[i])} r={1.2} fill={css(CLASS[0])} />)}
        {line && <path d={line} fill="none" stroke={css(CLASS[1])} strokeWidth={1.2} />}
      </svg>
    </div>
  )
}

export function Legend({ picture, classes }: { picture: PictureData; classes: number }) {
  if (picture.kind === 'curve') return <p className="legend"><span className="key round" /> examples <span className="key line" /> its guess</p>
  if (picture.kind !== 'plane') return null
  const n = Math.max(2, classes)
  return (
    <p className="legend">
      {Array.from({ length: n }, (_, c) => (
        <span key={c} className="legend-item">
          <svg width="12" height="12" viewBox="-2 -2 4 4" aria-hidden><Mark cx={0} cy={0} label={c} size={1.5} /></svg> class {c}
        </span>
      ))}
    </p>
  )
}
