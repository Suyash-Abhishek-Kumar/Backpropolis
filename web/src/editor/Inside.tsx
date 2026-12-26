// Opening a block up: the numbers inside it during the current step.
import { useState } from 'react'
import type { Histogram, Peek, Reading, WireReading } from '../engine/protocol'
import { num, signed } from '../format'
import type { Block } from '../graph/types'

const NEG = '#5aa9ff'
const POS = '#ff9f43'
const tone = (v: number) => (v < 0 ? NEG : POS)
const SMALL = 10

export function Inside({ block, peek }: { block: Block; peek: Peek | null }) {
  if (!peek || peek.block !== block.id) {
    return <p className="dim small">The numbers inside this block appear once the network can train.</p>
  }
  return (
    <div className="inside">
      <h3>Inside, at step {peek.step} <span className="dim small">first example of the batch</span></h3>
      {body(block, peek)}
    </div>
  )
}

function body(block: Block, peek: Peek) {
  switch (block.type) {
    case 'dataset': {
      const d = peek.dataset!
      return (
        <dl className="facts">
          <div><dt>Inputs as stored</dt><dd>{list(d.raw, peek.output?.size)}</dd></div>
          {peek.output && <div><dt>What the network sees{block.settings.normalize ? ' (normalized)' : ''}</dt><dd>{list(peek.output.values, peek.output.size)}</dd></div>}
          <div><dt>Right answer</dt><dd>{num(d.target, Number.isInteger(d.target) ? 0 : 3)}</dd></div>
          <div><dt>Batch</dt><dd>{d.batch} examples this step</dd></div>
        </dl>
      )
    }
    case 'dense':
      return <DenseInside peek={peek} />
    case 'activation':
    case 'dropout':
    case 'softmax':
      return <InOut peek={peek} kind={block.type === 'activation' ? block.settings.kind : block.type} />
    case 'loss': {
      const l = peek.loss!
      return (
        <dl className="facts">
          <div><dt>Prediction{block.settings.kind === 'mse' ? '' : ' (as probabilities)'}</dt><dd>{list(l.prediction)}</dd></div>
          <div><dt>Right answer</dt><dd>{num(l.target, Number.isInteger(l.target) ? 0 : 3)}</dd></div>
          <div><dt>Loss, averaged over the batch</dt><dd>{num(l.value, 4)}</dd></div>
        </dl>
      )
    }
    case 'optimizer': {
      const o = peek.optimizer!
      return (
        <dl className="facts">
          <div><dt>Size of the whole gradient</dt><dd>{num(o.gradientSize, 4)}</dd></div>
          <div><dt>Learning rate</dt><dd>{o.learningRate}</dd></div>
          <p className="dim small">Each weight moves against its own gradient, scaled by the learning rate{block.settings.kind === 'adam' ? ' and by how big its recent gradients have been' : ''}.</p>
        </dl>
      )
    }
    case 'probe':
      return peek.input ? <Bars reading={{ kind: 'values', ...peek.input }} wide /> : <p className="dim small">Wire something into this probe.</p>
  }
}

function InOut({ peek, kind }: { peek: Peek; kind: string }) {
  const input = peek.input?.values ?? []
  const output = peek.output?.values ?? []
  const shown = Math.min(input.length, 16)
  return (
    <>
      <table className="numbers">
        <thead><tr><th>In</th><th>Out</th>{peek.blame && <th title="How the loss changes with this output">Gradient at out</th>}{peek.inputBlame && <th title="How the loss changes with this input: what is passed back">Passed back</th>}</tr></thead>
        <tbody>
          {Array.from({ length: shown }, (_, i) => (
            <tr key={i}>
              <td>{signed(input[i], 3)}</td>
              <td>{signed(output[i], 3)}</td>
              {peek.blame && <td>{signed(peek.blame[i], 4)}</td>}
              {peek.inputBlame && <td>{signed(peek.inputBlame[i], 4)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {(peek.input?.size ?? 0) > shown && <p className="dim small">First {shown} of {peek.input!.size} values.</p>}
      {kind === 'step' && <p className="small">The slope of a step is 0 everywhere except the jump, so the gradient it passes back is always 0.</p>}
      {kind === 'relu' && <p className="dim small">ReLU passes positive values on and turns the rest to 0. Where it turned a value to 0, it passes no gradient back.</p>}
      {kind === 'dropout' && <p className="dim small">During training, silenced values become 0 and the rest are scaled up to keep the total about the same.</p>}
    </>
  )
}

function DenseInside({ peek }: { peek: Peek }) {
  const d = peek.dense!
  const [unit, setUnit] = useState(0)
  const u = Math.min(unit, d.units - 1)
  const small = d.weights && d.inputs <= SMALL && d.units <= SMALL
  return (
    <>
      {!d.learns && <p className="small warn-text">This block doesn't lead to the loss, so its weights never change.</p>}
      {small && peek.input && peek.output
        ? <Neurons peek={peek} selected={u} onSelect={setUnit} />
        : (
          <div className="spreads">
            <Spread title="Weights" h={d.weightSpread} />
            <Spread title="Gradients this step" h={d.gradientSpread} />
          </div>
        )}
      {d.weights && peek.input && (
        <div className="calc">
          <label className="unit-pick">
            Neuron
            <select value={u} onChange={(e) => setUnit(Number(e.target.value))}>
              {Array.from({ length: d.units }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
            </select>
          </label>
          <table className="numbers">
            <thead><tr><th>Input</th><th>× weight</th><th>= part</th><th title="How the loss changes with this weight">Gradient</th></tr></thead>
            <tbody>
              {d.weights[u].slice(0, 16).map((w, i) => {
                const x = peek.input!.values[i]
                return (
                  <tr key={i}>
                    <td>{signed(x, 3)}</td>
                    <td style={{ color: tone(w) }}>{signed(w, 3)}</td>
                    <td>{signed(x * w, 3)}</td>
                    <td>{d.gradients ? signed(d.gradients[u][i], 4) : ''}</td>
                  </tr>
                )
              })}
              {d.bias && (
                <tr><td>bias</td><td style={{ color: tone(d.bias[u]) }}>{signed(d.bias[u], 3)}</td><td>{signed(d.bias[u], 3)}</td><td>{d.biasGradients ? signed(d.biasGradients[u], 4) : ''}</td></tr>
              )}
              <tr className="total"><td colSpan={2}>Sum</td><td>{peek.output ? signed(peek.output.values[u], 3) : ''}</td><td /></tr>
            </tbody>
          </table>
          {d.inputs > 16 && <p className="dim small">First 16 of {d.inputs} inputs.</p>}
          <p className="dim small">Gradients are for the whole batch: how much the loss would change if that weight grew a little.</p>
        </div>
      )}
    </>
  )
}

/** Inputs on the left, neurons on the right, a line for every weight. */
function Neurons({ peek, selected, onSelect }: { peek: Peek; selected: number; onSelect: (u: number) => void }) {
  const d = peek.dense!
  const W = 290, rowGap = 34
  const height = Math.max(d.inputs, d.units) * rowGap + 10
  const y = (i: number, n: number) => height / 2 + (i - (n - 1) / 2) * rowGap
  const biggest = Math.max(1e-9, ...d.weights!.flat().map(Math.abs))
  const xIn = 34, xOut = W - 40
  return (
    <svg className="neurons" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Each input connects to every neuron through its own weight">
      {d.weights!.map((row, u) => row.map((w, i) => (
        <line key={`${u}-${i}`} x1={xIn + 16} y1={y(i, d.inputs)} x2={xOut - 16} y2={y(u, d.units)}
          stroke={tone(w)} strokeWidth={0.6 + 4 * Math.abs(w) / biggest}
          opacity={u === selected ? 0.95 : 0.3}><title>weight {signed(w, 3)}</title></line>
      )))}
      {peek.input!.values.map((v, i) => (
        <g key={i}>
          <circle cx={xIn} cy={y(i, d.inputs)} r={15} className="neuron-in" />
          <text x={xIn} y={y(i, d.inputs) + 4}>{num(v, 2)}</text>
        </g>
      ))}
      {peek.output!.values.map((v, u) => (
        <g key={u} className={`neuron ${u === selected ? 'selected' : ''}`} onClick={() => onSelect(u)} role="button" tabIndex={0}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(u)}>
          <circle cx={xOut} cy={y(u, d.units)} r={16} />
          <text x={xOut} y={y(u, d.units) + 4}>{num(v, 2)}</text>
          <text className="neuron-label" x={xOut + 22} y={y(u, d.units) + 4} textAnchor="start">{u + 1}</text>
        </g>
      ))}
    </svg>
  )
}

function Spread({ title, h }: { title: string; h: Histogram }) {
  const top = Math.max(1, ...h.counts)
  return (
    <figure className="spread">
      <figcaption className="small">{title}</figcaption>
      <svg viewBox={`0 0 ${h.counts.length * 6} 40`} preserveAspectRatio="none" role="img" aria-label={`${title}, from ${num(h.low, 3)} to ${num(h.high, 3)}`}>
        {h.counts.map((c, i) => {
          const mid = h.low + ((i + 0.5) / h.counts.length) * (h.high - h.low)
          return <rect key={i} x={i * 6 + 0.5} width={5} y={40 - (c / top) * 40} height={(c / top) * 40} fill={tone(mid)} />
        })}
      </svg>
      <div className="spread-axis dim small"><span>{num(h.low, 3)}</span><span>{num(h.high, 3)}</span></div>
    </figure>
  )
}

const LISTED = 12

/** The numbers on a wire during this step. */
export function OnWire({ reading: { forward, back }, fromData }: { reading: WireReading; /** It starts at the Dataset. */ fromData: boolean }) {
  return (
    <section className="inside" aria-label="On this wire">
      <h3>Right now <span className="dim small">{forward.kind === 'loss' ? 'whole batch' : 'first example of the batch'}</span></h3>
      {forward.kind !== 'values' ? <Bars reading={forward} />
        : forward.size <= LISTED ? (
          <table className="numbers">
            <thead><tr><th>Value →</th>{back && <th title="How the loss changes with this value">← Gradient</th>}</tr></thead>
            <tbody>
              {forward.values.map((v, i) => <tr key={i}><td>{signed(v, 3)}</td>{back && <td>{signed(back[i], 4)}</td>}</tr>)}
            </tbody>
          </table>
        ) : (
          <>
            <p className="small">Values →</p>
            <Spikes values={forward.values} size={forward.size} />
            {back && <><p className="small">← Gradient</p><Spikes values={back} size={forward.size} /></>}
          </>
        )}
      {forward.kind === 'values' && (back
        ? back.every((g) => g === 0) && <p className="warn-text small">For this example, no gradient comes back along this wire.</p>
        : <p className="dim small">{fromData ? 'The gradient stops at the first layer, because the data has nothing to learn.' : "This wire doesn't lead to the loss, so no gradient comes back along it."}</p>)}
    </section>
  )
}

function Spikes({ values, size }: { values: number[]; size: number }) {
  return (
    <div className="bars">
      <BarRow values={values} />
      <span className="dim small">
        {size} values, largest {num(Math.max(...values.map(Math.abs)), 4)}
        {size > values.length && `. Each bar is the largest of about ${Math.round(size / values.length)} neighbours`}
      </span>
    </div>
  )
}

/** Bars up for positive values, down for negative ones. */
export function BarRow({ values }: { values: readonly number[] }) {
  const real = values.map((v) => (Number.isFinite(v) ? v : 0))
  const top = Math.max(1e-9, ...real.map(Math.abs))
  const width = values.length * 6
  return (
    <svg viewBox={`0 0 ${width} 40`} preserveAspectRatio="none" aria-hidden="true">
      <line x1={0} x2={width} y1={20} y2={20} stroke="#343a44" strokeWidth={0.5} />
      {real.map((v, i) => (
        <rect key={i} x={i * 6 + 0.5} width={5} y={v < 0 ? 20 : 20 - (v / top) * 20} height={Math.max(0.5, (Math.abs(v) / top) * 20)} fill={tone(v)}
          opacity={0.45 + 0.55 * (Math.abs(v) / top)} />
      ))}
    </svg>
  )
}

/** A tiny bar chart of the values on a wire, for Probe blocks. */
export function Bars({ reading, wide = false }: { reading: Reading; wide?: boolean }) {
  if (reading.kind === 'loss') return <p className="probe-number">loss {num(reading.value, 4)}</p>
  if (reading.kind === 'target') return <p className="probe-number">answer {num(reading.value, Number.isInteger(reading.value) ? 0 : 3)}</p>
  const values = reading.values.slice(0, wide ? 64 : 24)
  if (values.length <= 4) {
    return <p className="probe-number">{values.map((v, i) => <span key={i} style={{ color: tone(v) }}>{signed(v, 3)} </span>)}</p>
  }
  const top = Math.max(1e-9, ...values.map(Math.abs))
  const width = values.length * 6
  return (
    <div className="bars">
      <svg viewBox={`0 0 ${width} 40`} preserveAspectRatio="none" role="img" aria-label={`${reading.size} values, largest ${num(top, 3)}`}>
        <line x1={0} x2={width} y1={20} y2={20} stroke="#343a44" strokeWidth={0.5} />
        {values.map((v, i) => (
          <rect key={i} x={i * 6 + 0.5} width={5} y={v < 0 ? 20 : 20 - (v / top) * 20} height={Math.max(0.5, (Math.abs(v) / top) * 20)} fill={tone(v)} />
        ))}
      </svg>
      <span className="dim small">{values.length < reading.size ? `first ${values.length} of ${reading.size}` : `${reading.size} values`}, largest {num(top, 2)}</span>
    </div>
  )
}

const list = (values: number[], size = values.length) =>
  values.slice(0, 12).map((v) => num(v, 3)).join(', ') + (size > 12 ? ` … (${size} in all)` : '')
