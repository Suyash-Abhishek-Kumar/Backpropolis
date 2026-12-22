import type { CSSProperties } from 'react'
import type { Session } from './engine/session'
import { num, signed, tone } from './format'
import { weightIndex, type LayerView } from './layers'

/** `layer` counts Dense blocks from 0. */
export type Selection =
  | { kind: 'wire'; layer: number; from: number; to: number }
  | { kind: 'neuron'; layer: number; to: number }

const WIRE_CAPTION = [
  'weights',
  'value × weight, flowing forward',
  'value × weight, flowing forward',
  'gradients, flowing backward',
  'new weights, after the nudge',
]
const TOP = 48
const BOTTOM = 400
const LEFT = 80
const RIGHT = 850
const TRAVEL = 0.45 // seconds per layer

export const neuronName = (layers: LayerView[], layer: number, i: number) => {
  if (layer < 0) return `x${i + 1}`
  if (layers[layer].isOutput) return 'guess'
  return layers.length > 2 ? `h${layer + 1}.${i + 1}` : `h${i + 1}`
}

type Props = {
  session: Session
  layers: LayerView[]
  running: boolean
  selected: Selection
  onSelect: (s: Selection) => void
}

export function NetworkView({ session, layers, running, selected, onSelect }: Props) {
  const { detail, current } = session
  // At full speed single values are a blur, so show only the weights.
  const phase = running ? 0 : session.phase
  const animationKey = `${session.step}-${session.phase}`
  const widest = Math.max(...layers.map((l) => l.layout.units))
  // With many neurons there is no room for a number on every wire.
  const compact = widest > 3
  const radius = compact ? Math.min(28, (BOTTOM - TOP) / widest / 2 - 3) : 36

  const columnX = (layer: number) => LEFT + ((layer + 1) / (layers.length + 1)) * (RIGHT - LEFT)
  const spot = (layer: number, i: number) => {
    const n = layer < 0 ? layers[0].layout.inputs : layers[layer].layout.units
    const gap = Math.min(150, (BOTTOM - TOP) / n)
    return { x: columnX(layer), y: (TOP + BOTTOM) / 2 + (i - (n - 1) / 2) * gap }
  }
  const same = (s: Selection) => JSON.stringify(s) === JSON.stringify(selected)
  const pick = (s: Selection, tab = true) => ({
    role: 'button',
    tabIndex: tab ? 0 : -1,
    onClick: () => onSelect(s),
    onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && onSelect(s),
  })

  const wires = layers.flatMap(({ layout, inputs }, layer) =>
    Array.from({ length: layout.units * layout.inputs }, (_, k) => {
      const to = Math.floor(k / layout.inputs)
      const from = k % layout.inputs
      return { layer, from, to, index: weightIndex(layout, from, to), value: inputs[from] }
    }),
  )
  // Draw the selected wire last so nothing covers it.
  wires.sort((a, b) => Number(isSame(a, selected)) - Number(isSame(b, selected)))
  const biggest = Math.max(1e-9, ...wires.map((w) => Math.abs(detail.gradients[w.index])))

  const node = (layer: number, i: number) => {
    const p = spot(layer, i)
    const l = layers[layer]
    const name = neuronName(layers, layer, i)
    const value = layer < 0 ? (running ? null : layers[0].inputs[i]) : phase >= 1 ? l.values[i] : null
    const blame = l && (phase === 3 || phase === 4) ? l.blame[i] : null
    // In the crowded view, blame takes the value's place while it flows back.
    const swap = compact && phase === 3 && blame !== null
    const shown = swap ? signed(blame) : value === null ? '·' : num(value, layer < 0 && Number.isInteger(value) ? 0 : 2)
    const sel: Selection = { kind: 'neuron', layer, to: i }
    const delay = phase === 3 ? (layers.length - 1 - layer) * TRAVEL : (layer + 1) * TRAVEL
    const reveal = phase === 1 || swap ? 'reveal' : ''
    return (
      <g key={name} className={`node ${l ? 'clickable' : ''} ${l && same(sel) ? 'selected' : ''}`}
        {...(l ? { ...pick(sel), 'aria-label': `Neuron ${name}` } : {})}>
        <circle cx={p.x} cy={p.y} r={layer < 0 ? Math.max(radius, 28) : radius} />
        {(!compact || radius > 26 || layer < 0) && <text x={p.x} y={p.y - 11} className="node-label">{name}</text>}
        <text key={animationKey} x={p.x} y={p.y + (!compact || radius > 26 || layer < 0 ? 8 : 5)}
          className={`node-value ${compact ? 'small' : ''} ${reveal} ${swap ? `blame ${tone(blame)}` : ''}`}
          style={{ animationDelay: `${delay}s` }}>
          {shown}
        </text>
        {blame !== null && !compact && (
          <text key={`b${animationKey}`} x={p.x} y={p.y + radius + 18}
            className={`blame ${tone(blame)} ${phase === 3 ? 'reveal' : ''}`} style={{ animationDelay: `${delay}s` }}>
            blame {signed(blame)}
          </text>
        )}
      </g>
    )
  }

  const out = spot(layers.length - 1, 0)
  const lossX = columnX(layers.length)

  return (
    <svg className="network" viewBox="0 0 930 455" role="group"
      aria-label={`Network: ${layers[0].layout.inputs} inputs, then layers of ${layers.map((l) => l.layout.units).join(', ')}`}>
      <g className="bands">
        <text x={columnX(-1)} y={24}>EXAMPLE</text>
        {layers.map((l, i) => <text key={i} x={columnX(i)} y={24}>{l.title}</text>)}
        <text x={lossX} y={24}>LOSS</text>
      </g>

      {wires.map((w) => {
        const a = spot(w.layer - 1, w.from)
        const b = spot(w.layer, w.to)
        const sel: Selection = { kind: 'wire', layer: w.layer, from: w.from, to: w.to }
        const weight = current[w.index]
        const back = phase === 3
        const shown = back ? detail.gradients[w.index] : phase === 1 || phase === 2 ? weight * w.value : weight
        const [start, end] = back ? [b, a] : [a, b]
        const flowing = (phase === 1 || phase === 3) && Math.abs(shown) > 0.0005
        const delay = (back ? layers.length - 1 - w.layer : w.layer) * TRAVEL
        const strength = Math.min(1, Math.abs(shown) / (back ? biggest : 2))
        const at = compact ? 0.5 : w.layer === 0 ? 0.7 : 0.34
        const lx = a.x + (b.x - a.x) * at
        const ly = a.y + (b.y - a.y) * at
        const chosen = same(sel)
        return (
          <g key={`${w.layer}-${w.from}-${w.to}`} className={`wire clickable ${tone(shown)} ${chosen ? 'selected' : ''}`}
            {...pick(sel, !compact)}
            aria-label={`Wire ${neuronName(layers, w.layer - 1, w.from)} to ${neuronName(layers, w.layer, w.to)}`}>
            <line className="hit" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={compact ? 8 : 20} />
            <line className="core" x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              strokeWidth={1 + strength * (compact ? 4 : 6)} opacity={(compact ? 0.15 : 0.3) + strength * 0.7} />
            {flowing && (
              <circle key={animationKey} className="pulse" r={(compact ? 2 : 4) + strength * (compact ? 3 : 5)}
                style={{
                  '--x1': `${start.x}px`, '--y1': `${start.y}px`, '--x2': `${end.x}px`, '--y2': `${end.y}px`,
                  animationDelay: `${delay}s`,
                } as CSSProperties} />
            )}
            {(!compact || chosen) && (
              <>
                <rect className="tag" x={lx - 26} y={ly - 11} width={52} height={22} rx={5} />
                <text className="tag-text" x={lx} y={ly + 5}>{signed(shown, back ? 3 : 2)}</text>
              </>
            )}
          </g>
        )
      })}

      <line className="plain" x1={out.x + radius} y1={out.y} x2={lossX - 36} y2={out.y} />
      {Array.from({ length: layers[0].layout.inputs }, (_, i) => node(-1, i))}
      {layers.flatMap((l, layer) => Array.from({ length: l.layout.units }, (_, i) => node(layer, i)))}
      <g className="node loss">
        <rect x={lossX - 36} y={out.y - 36} width={72} height={72} rx={8} />
        <text x={lossX} y={out.y - 12} className="node-label">loss</text>
        <text x={lossX} y={out.y + 8} className="node-value">{phase >= 2 ? num(detail.loss) : '·'}</text>
        <text x={lossX} y={out.y + 54} className="target">{running ? '' : `answer: ${detail.batch.y[0]}`}</text>
      </g>
      <text x={465} y={448} className="caption">
        {compact ? 'Wires and the selected number' : 'Numbers on wires'}: {WIRE_CAPTION[phase]}
      </text>
    </svg>
  )
}

const isSame = (w: { layer: number; from: number; to: number }, s: Selection) =>
  s.kind === 'wire' && s.layer === w.layer && s.from === w.from && s.to === w.to
