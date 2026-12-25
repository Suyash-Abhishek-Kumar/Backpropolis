import type { LayerGradient } from '../engine/protocol'

/** Compares how hard training pulls on each Dense layer. */
export function LayerGradients({ layers }: { layers: readonly LayerGradient[] }) {
  const largest = Math.max(...layers.map((l) => l.size))
  return (
    <section className="panel layer-gradients" aria-label="Gradient in each layer">
      <h2>Gradient in each layer</h2>
      <p className="dim small">Average size at this step</p>
      <dl>
        {layers.map((l, i) => (
          <div key={l.block}>
            <dt>Dense {i + 1}</dt>
            <dd>
              <span className="track"><span style={{ width: `${largest > 0 && Number.isFinite(largest) ? (l.size / largest) * 100 : 0}%` }} /></span>
              <output>{small(l.size)}</output>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Gradients can be tiny, so keep the first digit however small it is. */
function small(v: number): string {
  if (!Number.isFinite(v)) return 'too large'
  if (v === 0) return '0'
  if (v >= 0.01) return v < 1000 ? v.toFixed(3) : v.toExponential(0)
  return v < 1e-6 ? v.toExponential(0).replace('-', '−') : v.toFixed(Math.min(6, 1 - Math.floor(Math.log10(v))))
}
