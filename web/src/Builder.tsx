import { BENDS, MAX_LAYERS, MAX_UNITS, type Hidden } from './hidden'

/** Controls for shaping the network drawn below them. */
export function Builder({ hidden, suggested, onChange, onReset }: {
  hidden: readonly Hidden[]
  /** True while this is the network that comes with the problem. */
  suggested: boolean
  onChange: (hidden: Hidden[]) => void
  onReset: () => void
}) {
  const change = (i: number, patch: Partial<Hidden>) => onChange(hidden.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  return (
    <section className="panel builder" aria-label="Build the network">
      <h2>Hidden layers</h2>
      {hidden.length === 0 && <span className="dim">None: the inputs go straight to the guess.</span>}
      {hidden.map((l, i) => (
        <div key={i} className="builder-layer" role="group" aria-label={`Hidden layer ${i + 1}`}>
          <button aria-label="Remove a neuron" disabled={l.units <= 1} onClick={() => change(i, { units: l.units - 1 })}>−</button>
          <span className="builder-count">{l.units} neuron{l.units === 1 ? '' : 's'}</span>
          <button aria-label="Add a neuron" disabled={l.units >= MAX_UNITS} onClick={() => change(i, { units: l.units + 1 })}>+</button>
          <select aria-label="Activation" value={l.bend} onChange={(e) => change(i, { bend: e.target.value as Hidden['bend'] })}>
            {Object.entries(BENDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button aria-label="Remove this layer" title="Remove this layer" onClick={() => onChange(hidden.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      <button disabled={hidden.length >= MAX_LAYERS} onClick={() => onChange([...hidden, { units: 3, bend: hidden.at(-1)?.bend ?? 'tanh' }])}>+ Add layer</button>
      {!suggested && <button onClick={onReset}>Use the suggested network</button>}
      <span className="dim small builder-note">Any change starts training again. Up to {MAX_LAYERS} layers of {MAX_UNITS}.</span>
    </section>
  )
}
