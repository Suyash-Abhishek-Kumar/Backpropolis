import { useEffect, useMemo, useRef } from 'react'
import { useTraining } from '../editor/useTraining'
import { chain } from '../graph/build'
import { Picture } from '../viz/Picture'

const relu = { type: 'activation', kind: 'relu' } as const
const STOP = 700

/** A real network learning two spirals, on the home page. */
export function LiveDemo() {
  const graph = useMemo(() => chain({
    dataset: { name: 'spirals', samples: 400, noise: 0.02 },
    layers: [{ type: 'dense', units: 16 }, relu, { type: 'dense', units: 16 }, relu, { type: 'dense', units: 1 }],
    loss: 'binary-cross-entropy',
    optimizer: { kind: 'adam', learningRate: 0.01 },
  }), [])
  const training = useTraining(graph, true)
  const { phase, status, info, view } = training
  const ready = phase === 'ready' && status !== null
  const step = status?.step ?? 0

  // Start by itself once, unless the visitor prefers less motion.
  const started = useRef(false)
  useEffect(() => {
    if (!ready || started.current) return
    started.current = true
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) training.play('normal')
  }) // `training` is new on every render
  const over = step >= STOP
  useEffect(() => {
    if (over) training.pause()
  }, [over]) // eslint-disable-line react-hooks/exhaustive-deps

  const press = () => {
    if (status?.playing) return training.pause()
    if (over) training.goTo(0)
    training.play('normal')
  }
  const right = training.measurements.findLast((m) => m.step <= step)?.validation?.accuracy
  return (
    <figure className="demo">
      <div className="demo-picture">
        {info ? <Picture picture={info.picture} view={view} label="Two spirals of points, coloured by what the network guesses" /> : <div className="plane" />}
      </div>
      <figcaption>
        <button onClick={press} disabled={!ready}>{status?.playing ? 'Pause' : over ? 'Train again' : 'Train'}</button>
        <span className="demo-numbers"><b>Step {step}</b>{right != null && <> {Math.round(right * 100)}% right</>}</span>
        <span className="dim small">A real network learning to tell two spirals apart, right here in your browser.</span>
      </figcaption>
    </figure>
  )
}
