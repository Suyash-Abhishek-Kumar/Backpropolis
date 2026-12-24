import { UPDATE, type Session } from './engine/session'
import { num, signed } from './format'
import { weightIndex, type LayerView } from './layers'
import { neuronName, type Selection } from './NetworkView'

const paren = (v: number, d = 2) => (v < 0 ? `(${num(v, d)})` : num(v, d))
const plain = (v: number) => num(v, Number.isInteger(v) ? 0 : 2)

type Props = { session: Session; layers: LayerView[]; running: boolean }

/** Plain-language account of the current phase, using the real numbers. */
export function PhaseStory({ session, layers, running }: Props) {
  if (running) {
    return (
      <section className="panel story">
        <h2>Training</h2>
        <p>The five phases are repeating. Watch the loss fall and the boundary bend.</p>
        <p className="dim">Pause to look at a single step.</p>
      </section>
    )
  }
  const { detail } = session
  const many = detail.count > 1
  const output = layers.at(-1)!
  const guess = output.values[0]
  const answer = detail.batch.y[0]
  const lossBefore = session.measurements.findLast((m) => m.step <= session.step)!.train.loss
  const lossAfter = session.measured.train.loss
  const own = -Math.log(answer ? guess : 1 - guess)

  const stories = [
    <>
      <h2>1. Pick {many ? `${detail.count} examples` : 'an example'}</h2>
      {many && <p>They go through together, as a <b>batch</b>. The numbers in the circles follow the first one.</p>}
      <p>Its inputs are <b>{plain(layers[0].inputs[0])}</b> and <b>{plain(layers[0].inputs[1])}</b>, and the right answer is <b>{answer}</b>.</p>
      {many && <p className="dim">Inputs are rescaled first, so both have a similar range.</p>}
      {!many && <p>The network hasn't looked yet.</p>}
    </>,
    <>
      <h2>2. Forward</h2>
      <p>Each neuron multiplies what arrives by the weight on its wire, adds everything up{layers.some((l) => l.bend && !l.isOutput) ? ', and bends the result' : ''}.</p>
      <p>At the end, the network guesses <b>{num(guess)}</b>.</p>
    </>,
    <>
      <h2>3. How wrong was it?</h2>
      <p>It guessed <b>{num(guess)}</b> and the answer is <b>{answer}</b>, so the loss is <b>{num(own)}</b>.</p>
      {many && <p>Averaged over the batch, the loss is <b>{num(detail.loss)}</b>.</p>}
      <p className="dim">A perfect guess has a loss of 0. Being confident and wrong costs the most.</p>
    </>,
    <>
      <h2>4. Pass the blame back</h2>
      <p>The blame starts at the output: guess − answer = <b>{signed(output.blame[0])}</b>. {output.blame[0] > 0 ? 'Positive means "too high".' : 'Negative means "too low".'}</p>
      <p>It travels back along the same wires. Each wire's share is its <b>gradient</b>: how much the loss would change if that weight grew a little.{many && ' The batch averages these.'}</p>
    </>,
    <>
      <h2>5. Nudge every weight</h2>
      <p>Each weight moves a small step {session.settings.kind === 'sgd' ? <><b>against</b> its gradient. The learning rate sets the size of the step.</> : <><b>against</b> its recent gradients. Adam picks a step size for each weight, scaled by the learning rate.</>}</p>
      <p>
        Average loss: <b>{num(lossBefore, 4)}</b> → <b>{num(lossAfter, 4)}</b>
        {lossAfter > lossBefore && '. It went up: helping these examples can hurt the others.'}
      </p>
    </>,
  ]
  return <section className="panel story">{stories[session.phase]}</section>
}

type Row = { label: string; text: string; from: number }

/** The exact calculation behind whichever wire or neuron is selected. */
export function Inspector({ session, layers, running, selected }: Props & { selected: Selection }) {
  const { detail, before: p, phase, settings } = session
  const layer = layers[selected.layer]
  const { layout } = layer
  const u = selected.to
  const name = neuronName(layers, selected.layer, u)
  const many = detail.count > 1
  const blame = layer.blame[u]

  const nudge = (i: number) => {
    const now = num(session.current[i], 3)
    return settings.kind === 'sgd'
      ? `${num(p[i], 3)} − ${settings.learningRate} × ${paren(detail.gradients[i], 3)} = ${now}`
      : `${num(p[i], 3)} → ${now}`
  }
  const average = (i: number): Row[] =>
    many ? [{ label: `Gradient, averaged over the batch of ${detail.count}`, text: num(detail.gradients[i], 3), from: 3 }] : []

  let title: string
  let rows: Row[]
  if (selected.kind === 'wire') {
    const i = weightIndex(layout, selected.from, u)
    const value = layer.inputs[selected.from]
    title = `Wire: ${neuronName(layers, selected.layer - 1, selected.from)} → ${name}`
    rows = [
      { label: 'Weight', text: num(p[i], 3), from: 0 },
      { label: 'Forward: value × weight', text: `${num(value, 3)} × ${paren(p[i], 3)} = ${num(value * p[i], 3)}`, from: 1 },
      { label: `Gradient${many ? ' for this example' : ''}: value × blame of ${name}`, text: `${num(value, 3)} × ${paren(blame, 3)} = ${num(value * blame, 3)}`, from: 3 },
      ...average(i),
      { label: settings.kind === 'sgd' ? 'New weight: weight − rate × gradient' : 'New weight, chosen by Adam', text: nudge(i), from: UPDATE },
    ]
  } else {
    const bias = layout.bias! + u
    const parts = Array.from({ length: layout.inputs }, (_, k) => layer.inputs[k] * p[weightIndex(layout, k, u)])
    const total = parts.reduce((a, b) => a + b, 0)
    const added = layout.inputs <= 3 ? parts.map((v) => paren(v)).join(' + ') : num(total)
    title = `Neuron: ${name}`
    rows = [
      { label: 'Bias: a number added every time', text: num(p[bias], 3), from: 0 },
      {
        label: `Forward: ${layout.inputs <= 3 ? 'add up the wires and the bias' : `total of ${layout.inputs} wires, plus the bias`}`,
        text: `${added} + ${paren(p[bias])} = ${num(layer.sums[u])}`, from: 1,
      },
      ...(layer.bend ? [{ label: `${layer.isOutput ? 'Squash to 0..1' : 'Bend it'} with ${layer.bend}`, text: `${layer.bend}(${num(layer.sums[u])}) = ${num(layer.values[u])}`, from: 1 }] : []),
      layer.isOutput
        ? { label: 'Blame: guess − answer', text: `${num(layer.values[u])} − ${detail.batch.y[0]} = ${num(blame)}`, from: 3 }
        : {
            label: layer.bend ? `Blame: total passed back × slope of ${layer.bend}` : 'Blame: total passed back',
            text: !layer.bend ? num(blame, 3) : `${num(layer.valueBlame[u], 3)} × ${num(layer.valueBlame[u] ? blame / layer.valueBlame[u] : 0)} = ${num(blame, 3)}`, from: 3,
          },
      ...average(bias),
      { label: 'New bias', text: nudge(bias), from: UPDATE },
    ]
  }

  return (
    <section className="panel inspector">
      <h2>{title}</h2>
      {running ? (
        <p className="dim">Pause to see the calculation.</p>
      ) : (
        <dl>
          {rows.map((r) => (
            <div key={r.label} className={r.from > phase ? 'later' : r.from === phase ? 'now' : ''}>
              <dt>{r.label}</dt>
              <dd>{r.from > phase ? 'not yet' : r.text}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="dim small">Click any wire or neuron to inspect it. Numbers are rounded.</p>
    </section>
  )
}
