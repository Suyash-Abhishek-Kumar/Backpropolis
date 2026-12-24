import { useState } from 'react'
import { LossChart } from '../Charts'
import type { Speed } from '../engine/protocol'
import { DATASETS } from '../graph/blocks'
import type { Graph } from '../graph/types'
import type { Validation } from '../graph/validate'
import { num } from '../format'
import { Legend, Picture } from '../viz/Picture'
import type { Training } from './useTraining'

const SPEEDS: { id: Speed; name: string }[] = [
  { id: 'slow', name: 'Slow' },
  { id: 'normal', name: 'Normal' },
  { id: 'fast', name: 'Fast' },
]

export function TrainPanel({ training, graph, validation, advice = true }: {
  training: Training; graph: Graph; validation: Validation
  /** Say how to fix training that blew up. Off in quests, where that is the puzzle. */
  advice?: boolean
}) {
  const [speed, setSpeed] = useState<Speed>('normal')
  const { status, info, phase } = training
  const ready = phase === 'ready' && !training.stale && status !== null
  const playing = ready && status.playing
  const firstError = validation.problems.find((p) => p.level === 'error')
  const now = status && training.measurements.findLast((m) => m.step <= status.step)
  const dataset = graph.blocks.find((b) => b.type === 'dataset')
  const classes = dataset?.type === 'dataset' ? DATASETS[dataset.settings.name]?.size ?? 2 : 2

  let message: string
  if (!validation.ok) message = `Can't train yet: ${firstError?.message ?? 'the network has a problem.'}`
  else if (phase !== 'ready' || training.stale) message = training.message ?? 'Getting ready…'
  else if (status?.diverged) message = `✕ Training blew up: the numbers grew too large.${advice ? ' Rewind and lower the learning rate.' : ''}`
  else if (training.message) message = training.message
  else if (now?.validation?.accuracy != null) message = `${pct(now.validation.accuracy)} of unseen examples right`
  else if (now?.validation) message = `Loss on unseen examples: ${num(now.validation.loss, 3)}`
  else message = now?.train.accuracy != null ? `${pct(now.train.accuracy)} of training examples right` : ''

  return (
    <section className="train" aria-label="Training">
      <div className="controls">
        <button className="primary" disabled={!ready || (!playing && status.diverged)}
          onClick={() => (playing ? training.pause() : training.play(speed))}>
          {playing ? 'Pause' : 'Train'}
        </button>
        <button disabled={!ready || status.diverged} onClick={training.step}>Step ▶</button>
        <label>
          Speed
          <select value={speed} onChange={(e) => {
            const next = e.target.value as Speed
            setSpeed(next)
            if (playing) training.play(next)
          }}>
            {SPEEDS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="grow">
          <span>Step {status?.step ?? 0}</span>
          <input type="range" aria-label="Rewind to step" min={0} max={Math.max(1, status?.reached ?? 0)} value={status?.step ?? 0}
            disabled={!ready} onChange={(e) => training.goTo(Number(e.target.value))} />
        </label>
        <span className={`train-status ${!validation.ok || status?.diverged || phase === 'error' ? 'bad' : ''}`} role="status">{message}</span>
      </div>
      <div className="train-results">
        {ready && now
          ? <LossChart measurements={training.measurements} now={now} width={960} />
          : <section className="panel chart empty"><h2>Average loss</h2><p className="dim small">Appears once the network is complete.</p></section>}
        <section className="panel chart">
          <h2>{info?.picture.kind === 'curve' ? 'What it predicts' : info?.picture.kind === 'plane' ? 'What it would guess everywhere' : 'Results'}</h2>
          {ready && info && now && (
            <div className={info.picture.kind === 'none' ? '' : 'outcome'}>
              {info.picture.kind !== 'none' && <Picture picture={info.picture} view={training.view} />}
              <div className="outcome-text">
                {info.picture.kind !== 'none' && <Legend picture={info.picture} classes={classes} />}
                <dl className="facts">
                  <div><dt>Training</dt><dd>{describe(now.train)}</dd></div>
                  {now.validation && <div><dt>Unseen (validation)</dt><dd>{describe(now.validation)}</dd></div>}
                  {info.picture.kind === 'none' && <div><dt>Network</dt><dd>{info.parameters.toLocaleString('en')} parameters, {info.train.toLocaleString('en')} training examples</dd></div>}
                </dl>
              </div>
            </div>
          )}
        </section>
      </div>
    </section>
  )
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`
const describe = (m: { loss: number; accuracy: number | null }) =>
  `loss ${num(m.loss, 3)}${m.accuracy != null ? `, ${pct(m.accuracy)} right` : ''}`
