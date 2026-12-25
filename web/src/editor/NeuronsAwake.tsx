/** Shows which hidden neurons react to the data, and which are dead. */
export function NeuronsAwake({ shares }: { shares: readonly number[] }) {
  return (
    <section className="panel layer-gradients neurons-awake" aria-label="How often each neuron reacts">
      <h2>How often each neuron reacts</h2>
      <dl>
        {shares.map((share, i) => (
          <div key={i}>
            <dt><span className="sr-only">Neuron </span>{i + 1}</dt>
            <dd>
              <span className="track"><span style={{ width: `${share * 100}%` }} /></span>
              <output className={share === 0 ? 'bad' : undefined}>{Math.round(share * 100)}%</output>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
