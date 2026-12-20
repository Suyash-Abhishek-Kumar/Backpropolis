import type { CSSProperties } from 'react'
import { at, HIDDEN, type Session } from './engine/xor'
import { num, signed, tone } from './format'

export type Selection =
  | { kind: 'hiddenWire'; input: number; hidden: number }
  | { kind: 'outWire'; hidden: number }
  | { kind: 'hidden'; hidden: number }
  | { kind: 'out' }

const INPUT = [{ x: 80, y: 150 }, { x: 80, y: 300 }]
const HID = [{ x: 380, y: 85 }, { x: 380, y: 225 }, { x: 380, y: 365 }]
const OUT = { x: 660, y: 225 }
const LOSS = { x: 850, y: 225 }
const R = 36

const WIRE_CAPTION = [
  'weights',
  'value × weight, flowing forward',
  'value × weight, flowing forward',
  'gradients, flowing backward',
  'new weights, after the nudge',
]

type Props = { session: Session; running: boolean; selected: Selection; onSelect: (s: Selection) => void }

export function NetworkView({ session, running, selected, onSelect }: Props) {
  const { trace: t, current } = session
  // At full speed single values are a blur, so show only the weights.
  const phase = running ? 0 : session.phase
  const animationKey = `${session.step}-${session.phase}`
  const isSelected = (s: Selection) => JSON.stringify(s) === JSON.stringify(selected)
  const pick = (s: Selection) => ({
    role: 'button',
    tabIndex: 0,
    onClick: () => onSelect(s),
    onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && onSelect(s),
  })

  const wires = [
    ...HID.flatMap((to, h) =>
      INPUT.map((from, i) => ({
        from, to, layer: 0, labelAt: 0.7, param: at.hiddenWeight(i, h), value: t.x[i],
        name: `x${i + 1} to h${h + 1}`,
        sel: { kind: 'hiddenWire', input: i, hidden: h } as Selection,
      })),
    ),
    ...HID.map((from, h) => ({
      from, to: OUT, layer: 1, labelAt: 0.34, param: at.outWeight(h), value: t.hidden[h],
      name: `h${h + 1} to output`,
      sel: { kind: 'outWire', hidden: h } as Selection,
    })),
  ]

  const node = (
    p: { x: number; y: number }, label: string, value: string | null, blame: number | null,
    layer: number, sel?: Selection,
  ) => (
    <g key={label} className={`node ${sel ? 'clickable' : ''} ${sel && isSelected(sel) ? 'selected' : ''}`}
      {...(sel ? { ...pick(sel), 'aria-label': `Neuron ${label}` } : {})}>
      <circle cx={p.x} cy={p.y} r={R} />
      <text x={p.x} y={p.y - 12} className="node-label">{label}</text>
      <text key={`v${animationKey}`} x={p.x} y={p.y + 8}
        className={`node-value ${phase === 1 ? 'reveal' : ''}`} style={{ animationDelay: `${layer * 0.45}s` }}>
        {value ?? '·'}
      </text>
      {blame !== null && (
        <text key={`b${animationKey}`} x={p.x} y={p.y + R + 18} className={`blame ${tone(blame)} ${phase === 3 ? 'reveal' : ''}`}
          style={{ animationDelay: `${(2 - layer) * 0.45}s` }}>
          blame {signed(blame)}
        </text>
      )}
    </g>
  )

  const forwardDone = phase >= 1
  const blameShown = phase === 3 || phase === 4

  return (
    <svg className="network" viewBox="0 0 930 455" role="group" aria-label="Network: 2 inputs, 3 hidden neurons, 1 output">
      <g className="bands">
        <text x={80} y={24}>EXAMPLE</text>
        <text x={380} y={24}>DENSE 3 + TANH</text>
        <text x={660} y={24}>DENSE 1 + SIGMOID</text>
        <text x={850} y={24}>LOSS</text>
      </g>

      {wires.map((w) => {
        const weight = current[w.param]
        const gradient = t.grads[w.param]
        const shown = phase === 3 ? gradient : phase === 1 || phase === 2 ? weight * w.value : weight
        const back = phase === 3
        const [a, b] = back ? [w.to, w.from] : [w.from, w.to]
        const flowing = (phase === 1 || phase === 3) && Math.abs(shown) > 0.0005
        const delay = (back ? 1 - w.layer : w.layer) * 0.45
        const lx = w.from.x + (w.to.x - w.from.x) * w.labelAt
        const ly = w.from.y + (w.to.y - w.from.y) * w.labelAt
        const strength = Math.min(1, Math.abs(shown) / (back ? 0.4 : 2))
        return (
          <g key={w.name} className={`wire clickable ${tone(shown)} ${isSelected(w.sel) ? 'selected' : ''}`}
            {...pick(w.sel)} aria-label={`Wire ${w.name}`}>
            <line className="hit" x1={w.from.x} y1={w.from.y} x2={w.to.x} y2={w.to.y} />
            <line className="core" x1={w.from.x} y1={w.from.y} x2={w.to.x} y2={w.to.y}
              strokeWidth={1 + strength * 6} opacity={0.3 + strength * 0.7} />
            {flowing && (
              <circle key={animationKey} className="pulse" r={4 + strength * 5}
                style={{
                  '--x1': `${a.x}px`, '--y1': `${a.y}px`, '--x2': `${b.x}px`, '--y2': `${b.y}px`,
                  animationDelay: `${delay}s`,
                } as CSSProperties} />
            )}
            <rect className="tag" x={lx - 26} y={ly - 11} width={52} height={22} rx={5} />
            <text className="tag-text" x={lx} y={ly + 5}>{phase === 3 ? signed(shown, 3) : signed(shown)}</text>
          </g>
        )
      })}

      <line className="plain" x1={OUT.x + R} y1={OUT.y} x2={LOSS.x - R} y2={LOSS.y} />
      {INPUT.map((p, i) => node(p, `x${i + 1}`, running ? null : String(t.x[i]), null, 0))}
      {Array.from({ length: HIDDEN }, (_, h) =>
        node(HID[h], `h${h + 1}`, forwardDone ? num(t.hidden[h]) : null, blameShown ? t.hiddenBlame[h] : null, 1,
          { kind: 'hidden', hidden: h }))}
      {node(OUT, 'guess', forwardDone ? num(t.guess) : null, blameShown ? t.outBlame : null, 2, { kind: 'out' })}
      <g className="node loss">
        <rect x={LOSS.x - R} y={LOSS.y - R} width={R * 2} height={R * 2} rx={8} />
        <text x={LOSS.x} y={LOSS.y - 12} className="node-label">loss</text>
        <text x={LOSS.x} y={LOSS.y + 8} className="node-value">{phase >= 2 ? num(t.loss) : '·'}</text>
        <text x={LOSS.x} y={LOSS.y + R + 18} className="target">{running ? '' : `answer: ${t.target}`}</text>
      </g>
      <text x={465} y={448} className="caption">Numbers on wires: {WIRE_CAPTION[phase]}</text>
    </svg>
  )
}
