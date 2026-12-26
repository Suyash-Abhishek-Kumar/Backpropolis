import { useEffect, useState, type ReactNode } from 'react'
import { BLOCKS, DATASETS } from '../graph/blocks'
import { changeSettings, removeBlocks, removeWires, wireId } from '../graph/edit'
import type { Peek, WireReading } from '../engine/protocol'
import type { Block, BlockOf, BlockType, DatasetName, Graph, ManualWeights } from '../graph/types'
import { pinKey, type Problem, type Validation } from '../graph/validate'
import { ACTIVATIONS, LOSSES, OPTIMIZERS, parametersOf, shapeLabel, title } from './describe'
import { Inside, OnWire } from './Inside'
import { useEditor } from './store'

const DATASET_TITLES = Object.fromEntries(Object.entries(DATASETS).map(([k, d]) => [k, d.title])) as Record<DatasetName, string>

type InspectorProps = {
  graph: Graph; validation: Validation; peek: Peek | null
  /** What each wire carries now, by wire id. */
  wires: Record<string, WireReading>
  /** Kinds of block a quest won't let the student change. */
  locked?: readonly BlockType[]
}

export function Inspector({ graph, validation, peek, wires, locked = [] }: InspectorProps) {
  const { selection } = useEditor()
  const block = selection?.kind === 'block' ? graph.blocks.find((b) => b.id === selection.id) : undefined
  const wire = selection?.kind === 'wire' ? graph.wires.find((w) => wireId(w) === selection.id) : undefined
  return (
    <aside className="inspector-panel" aria-label="Inspector">
      {block ? <BlockSettings key={block.id} block={block} graph={graph} validation={validation} peek={peek} locked={locked.includes(block.type)} />
        : wire ? <WireDetails graph={graph} validation={validation} id={wireId(wire)} reading={wires[wireId(wire)]} />
          : <NetworkDetails graph={graph} validation={validation} />}
    </aside>
  )
}

function BlockSettings({ block, graph, validation, peek, locked }: { block: Block; graph: Graph; validation: Validation; peek: Peek | null; locked: boolean }) {
  const { apply, select } = useEditor()
  const mine = peek?.block === block.id ? peek : null
  const inputs = inputSize(block, graph, validation)
  const set = (key: string, value: unknown) => {
    // Typing weights by hand starts from the weights the block has now.
    if (block.type === 'dense' && key === 'init' && value === 'manual') {
      const manual = fit(block, inputs ?? 0, mine)
      apply(changeSettings(graph, block.id, { init: 'manual', manual }))
      return
    }
    apply(changeSettings(graph, block.id, { [key]: value }), `${block.id}.${key}`)
  }
  const parameters = parametersOf(block, graph, validation)
  return (
    <>
      <h2>{title(block)} <span className="dim small">{block.id}</span></h2>
      <p className="dim small">{BLOCKS[block.type].help}</p>
      {locked && <p className="small">This quest keeps this block as it is.</p>}
      <fieldset className="fields" disabled={locked}>{fields(block, set)}</fieldset>
      {block.type === 'dense' && inputs !== null && (
        <HandWeights block={block} inputs={inputs}
          onChange={(manual) => apply(changeSettings(graph, block.id, { manual }), `${block.id}.manual`)}
          onStart={() => set('init', 'manual')} />
      )}
      {parameters !== null && <p className="small">{parameters.toLocaleString('en')} parameters to learn</p>}
      <Outputs block={block} validation={validation} />
      <ProblemList problems={validation.problems.filter((p) => p.block === block.id)} />
      {validation.ok && <Inside block={block} peek={mine} />}
      {!locked && <button className="danger" onClick={() => { apply(removeBlocks(graph, [block.id])); select(null) }}>Delete block</button>}
    </>
  )
}

function Outputs({ block, validation }: { block: Block; validation: Validation }) {
  const pins = Object.keys(BLOCKS[block.type].outputs)
  if (!pins.length) return null
  return (
    <dl className="facts">
      {pins.map((pin) => (
        <div key={pin}><dt>"{pin}" carries</dt><dd>{shapeLabel(validation.shapes.get(pinKey(block.id, pin)))} per example</dd></div>
      ))}
    </dl>
  )
}

function fields(block: Block, set: (key: string, value: unknown) => void): ReactNode {
  switch (block.type) {
    case 'dataset': {
      const s = block.settings
      const fixed = s.name === 'xor-corners'
      return (
        <>
          <Choice label="Data" value={s.name} options={DATASET_TITLES}
            onChange={(v) => set('name', v)} />
          {!fixed && <NumberField label="Examples" value={s.samples} step={50} onChange={(v) => set('samples', v)} />}
          {!fixed && s.name !== 'mnist' && <NumberField label="Noise" value={s.noise} step={0.05} onChange={(v) => set('noise', v)} />}
          {!fixed && <NumberField label="Held back to check (validation)" value={s.validation} step={0.05} onChange={(v) => set('validation', v)} />}
          <NumberField label="Batch size" value={s.batchSize} step={1} onChange={(v) => set('batchSize', v)} />
          <Check label="Normalize inputs" value={s.normalize} onChange={(v) => set('normalize', v)} />
        </>
      )
    }
    case 'dense':
      return (
        <>
          <NumberField label="Units" value={block.settings.units} step={1} onChange={(v) => set('units', v)} />
          <Choice label="Starting weights" value={block.settings.init}
            options={{ xavier: 'Xavier (good for tanh, sigmoid)', he: 'He (good for ReLU)', random: 'Random, -1 to 1', zeros: 'All zero', manual: 'Typed in by hand' }}
            onChange={(v) => set('init', v)} />
          <Check label="Bias" value={block.settings.bias} onChange={(v) => set('bias', v)} />
        </>
      )
    case 'activation':
      return <Choice label="Function" value={block.settings.kind} options={ACTIVATIONS} onChange={(v) => set('kind', v)} />
    case 'dropout':
      return <NumberField label="Fraction dropped" value={block.settings.rate} step={0.05} onChange={(v) => set('rate', v)} />
    case 'loss':
      return <Choice label="Measure" value={block.settings.kind} options={LOSSES} onChange={(v) => set('kind', v)} />
    case 'optimizer': {
      const s = block.settings
      return (
        <>
          <Choice label="Method" value={s.kind} options={OPTIMIZERS} onChange={(v) => set('kind', v)} />
          <NumberField label="Learning rate" value={s.learningRate} step={0.001} onChange={(v) => set('learningRate', v)} />
          {s.kind !== 'sgd' && <NumberField label={s.kind === 'adam' ? 'Momentum (beta 1)' : 'Momentum'} value={s.momentum} step={0.05} onChange={(v) => set('momentum', v)} />}
          <NumberField label="Weight decay" value={s.weightDecay} step={0.0001} onChange={(v) => set('weightDecay', v)} />
          <p className="dim small">These three can change during training without starting again.</p>
        </>
      )
    }
    default:
      return null
  }
}

function inputSize(block: Block, graph: Graph, validation: Validation): number | null {
  const wire = graph.wires.find((w) => w.to.block === block.id && w.to.pin === 'x')
  const shape = wire && validation.shapes.get(pinKey(wire.from.block, wire.from.pin))
  return shape?.kind === 'values' ? shape.size : null
}

const MAX_TYPED = 16
const round = (v: number) => Math.round(v * 1000) / 1000

/**
 * Hand-set weights resized to fit the block. Missing numbers come from the
 * block's current weights when known, otherwise 0.
 */
function fit(block: BlockOf<'dense'>, inputs: number, peek: Peek | null): ManualWeights {
  const old = block.settings.manual
  const now = peek?.dense
  const pick = (u: number, i: number) => old?.weights?.[u]?.[i] ?? now?.weights?.[u]?.[i] ?? 0
  return {
    weights: Array.from({ length: block.settings.units }, (_, u) => Array.from({ length: inputs }, (_, i) => round(pick(u, i)))),
    bias: Array.from({ length: block.settings.units }, (_, u) => round(old?.bias?.[u] ?? now?.bias?.[u] ?? 0)),
  }
}

function HandWeights({ block, inputs, onChange, onStart }: {
  block: BlockOf<'dense'>; inputs: number; onChange: (m: ManualWeights) => void; onStart: () => void
}) {
  const s = block.settings
  if (s.init !== 'manual') {
    if (inputs > MAX_TYPED || s.units > MAX_TYPED) return null
    return <button onClick={onStart}>Type in the weights by hand</button>
  }
  if (inputs > MAX_TYPED || s.units > MAX_TYPED) {
    return <p className="small">This block has too many weights to type in here. Choose another kind of starting weights.</p>
  }
  const m = s.manual
  const fits = !!m && m.weights.length === s.units && m.weights.every((r) => r.length === inputs) && m.bias.length === s.units
  if (!fits) return <button onClick={() => onChange(fit(block, inputs, null))}>Resize the weights to fit {s.units} × {inputs}</button>
  const setWeight = (u: number, i: number, v: number) =>
    onChange({ ...m, weights: m.weights.map((row, r) => (r === u ? row.map((w, c) => (c === i ? v : w)) : row)) })
  const setBias = (u: number, v: number) => onChange({ ...m, bias: m.bias.map((b, r) => (r === u ? v : b)) })
  return (
    <div className="hand">
      <p className="small">Starting weights. Each row is one neuron: a weight for each input, then its bias.</p>
      <table className="weights-table">
        <thead>
          <tr><th />{Array.from({ length: inputs }, (_, i) => <th key={i}>x{i + 1}</th>)}{s.bias && <th>bias</th>}</tr>
        </thead>
        <tbody>
          {m.weights.map((row, u) => (
            <tr key={u}>
              <th>{u + 1}</th>
              {row.map((w, i) => <td key={i}><Cell value={w} label={`Neuron ${u + 1}, weight for input ${i + 1}`} onChange={(v) => setWeight(u, i, v)} /></td>)}
              {s.bias && <td><Cell value={m.bias[u]} label={`Neuron ${u + 1}, bias`} onChange={(v) => setBias(u, v)} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Cell({ value, label, onChange }: { value: number; label: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => {
    if (Number(text) !== value) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input type="number" step={0.1} aria-label={label} value={text}
      onChange={(e) => { setText(e.target.value); onChange(e.target.value.trim() === '' ? NaN : Number(e.target.value)) }} />
  )
}

function WireDetails({ graph, validation, id, reading }: { graph: Graph; validation: Validation; id: string; reading?: WireReading }) {
  const { apply, select } = useEditor()
  const wire = graph.wires.find((w) => wireId(w) === id)!
  const name = (block: string) => {
    const b = graph.blocks.find((x) => x.id === block)
    return b ? title(b) : block
  }
  return (
    <>
      <h2>Wire</h2>
      <p>{name(wire.from.block)} "{wire.from.pin}" → {name(wire.to.block)} "{wire.to.pin}"</p>
      <p className="small">Carries {shapeLabel(validation.shapes.get(pinKey(wire.from.block, wire.from.pin)))} for each example in the batch.</p>
      <ProblemList problems={validation.problems.filter((p) => p.wire && wireId(p.wire) === id)} />
      {validation.ok && reading && <OnWire reading={reading} fromData={graph.blocks.some((b) => b.id === wire.from.block && b.type === 'dataset')} />}
      <button className="danger" onClick={() => { apply(removeWires(graph, [wire])); select(null) }}>Delete wire</button>
    </>
  )
}

function NetworkDetails({ graph, validation }: { graph: Graph; validation: Validation }) {
  const { apply } = useEditor()
  const parameters = graph.blocks.reduce((sum, b) => sum + (parametersOf(b, graph, validation) ?? 0), 0)
  return (
    <>
      <h2>Network</h2>
      <p className="small">{graph.blocks.length} block{graph.blocks.length === 1 ? '' : 's'}, {graph.wires.length} wire{graph.wires.length === 1 ? '' : 's'}, {parameters.toLocaleString('en')} parameters.</p>
      <div className="fields">
        <NumberField label="Random seed" value={graph.seed} step={1}
          onChange={(v) => Number.isInteger(v) && apply({ ...graph, seed: v }, 'seed')} />
      </div>
      <p className="dim small">The seed decides the data, the starting weights and the order of examples. The same seed always trains the same way.</p>
      <h2>How to edit</h2>
      <ul className="dim small tips">
        <li>Drag from a pin on the right of a block to a pin on the left of another to wire them.</li>
        <li>Click a block or wire to change or delete it. Delete or Backspace removes it too.</li>
        <li>Ctrl or ⌘ + Z undoes, Shift + Z redoes.</li>
        <li>Your work is kept in this browser. Save it to a file to share it.</li>
      </ul>
    </>
  )
}

export function ProblemList({ problems, onPick }: { problems: Problem[]; onPick?: (p: Problem) => void }) {
  if (!problems.length) return null
  return (
    <ul className="problems">
      {problems.map((p, i) => (
        <li key={i} className={p.level}>
          <span className="icon" aria-label={p.level === 'error' ? 'Problem' : 'Warning'}>{p.level === 'error' ? '✕' : '!'}</span>
          {onPick && (p.block || p.wire) ? <button className="link" onClick={() => onPick(p)}>{p.message}</button> : <span>{p.message}</span>}
        </li>
      ))}
    </ul>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.entries(options) as [T, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  )
}

function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/** Keeps what is typed, even half-finished like "0.", and passes on the number. */
function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => {
    if (Number(text) !== value) setText(String(value))
    // Only outside changes, such as undo, should replace what is typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <label>
      <span>{label}</span>
      <input type="number" value={text} step={step}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value.trim() === '' ? NaN : Number(e.target.value)) }} />
    </label>
  )
}
