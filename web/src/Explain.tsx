import { at, HIDDEN, type Session } from './engine/xor'
import { num, signed } from './format'
import type { Selection } from './NetworkView'

const paren = (v: number, d = 2) => (v < 0 ? `(${num(v, d)})` : num(v, d))

/** Plain-language account of the current phase, using the real numbers. */
export function PhaseStory({ session, running }: { session: Session; running: boolean }) {
  if (running) {
    return (
      <section className="panel story">
        <h2>Training</h2>
        <p>The five phases are repeating, one example at a time. Watch the loss fall and the boundary bend.</p>
        <p className="dim">Pause to look at a single step.</p>
      </section>
    )
  }
  const t = session.trace
  const stories = [
    <>
      <h2>1. Pick an example</h2>
      <p>The inputs are <b>{t.x[0]}</b> and <b>{t.x[1]}</b>. XOR asks: are they different?</p>
      <p>The right answer is <b>{t.target}</b>. The network hasn't looked yet.</p>
    </>,
    <>
      <h2>2. Forward</h2>
      <p>Each neuron multiplies what arrives by the weight on its wire, adds everything up, and bends the result.</p>
      <p>At the end, the network guesses <b>{num(t.guess)}</b>.</p>
    </>,
    <>
      <h2>3. How wrong was it?</h2>
      <p>It guessed <b>{num(t.guess)}</b> and the answer is <b>{t.target}</b>, so the loss is <b>{num(t.loss)}</b>.</p>
      <p className="dim">A perfect guess has a loss of 0. Being confident and wrong costs the most.</p>
    </>,
    <>
      <h2>4. Pass the blame back</h2>
      <p>
        The blame starts at the output: guess − answer = <b>{signed(t.outBlame)}</b>. {t.outBlame > 0 ? 'Positive means "too high".' : 'Negative means "too low".'}
      </p>
      <p>It travels back along the same wires. Each wire's share is its <b>gradient</b>: how much the loss would change if that weight grew a little.</p>
    </>,
    <>
      <h2>5. Nudge every weight</h2>
      <p>Each weight moves a small step <b>against</b> its gradient. The learning rate sets the size of the step.</p>
      <p>
        Average loss over all four examples: <b>{num(session.losses[session.step], 4)}</b> → <b>{num(session.losses[session.step + 1], 4)}</b>
        {session.losses[session.step + 1] > session.losses[session.step] && '. It went up: helping one example can hurt the others.'}
      </p>
    </>,
  ]
  return <section className="panel story">{stories[session.phase]}</section>
}

type Row = { label: string; text: string; from: number }

/** The exact calculation behind whichever wire or neuron is selected. */
export function Inspector({ session, selected, running }: { session: Session; selected: Selection; running: boolean }) {
  const t = session.trace
  const p = session.before
  const { phase } = session
  const rate = session.rates[session.step] ?? session.learningRate
  const update = (i: number) =>
    `${num(p[i], 3)} − ${rate} × ${paren(t.grads[i], 3)} = ${num(p[i] - rate * t.grads[i], 3)}`

  let title: string
  let rows: Row[]
  if (selected.kind === 'hiddenWire' || selected.kind === 'outWire') {
    const isOut = selected.kind === 'outWire'
    const h = selected.hidden
    const i = isOut ? at.outWeight(h) : at.hiddenWeight(selected.input, h)
    const value = isOut ? t.hidden[h] : t.x[selected.input]
    const blame = isOut ? t.outBlame : t.hiddenBlame[h]
    const target = isOut ? 'guess' : `h${h + 1}`
    title = `Wire: ${isOut ? `h${h + 1}` : `x${selected.input + 1}`} → ${target}`
    rows = [
      { label: 'Weight', text: num(p[i], 3), from: 0 },
      { label: 'Forward: value × weight', text: `${num(value, 3)} × ${paren(p[i], 3)} = ${num(value * p[i], 3)}`, from: 1 },
      { label: `Gradient: value × blame of ${target}`, text: `${num(value, 3)} × ${paren(blame, 3)} = ${num(t.grads[i], 3)}`, from: 3 },
      { label: 'New weight: weight − rate × gradient', text: update(i), from: 4 },
    ]
  } else if (selected.kind === 'hidden') {
    const h = selected.hidden
    const b = at.hiddenBias(h)
    const slope = 1 - t.hidden[h] ** 2
    title = `Neuron: h${h + 1}`
    rows = [
      { label: 'Bias: a number added every time', text: num(p[b], 3), from: 0 },
      {
        label: 'Forward: add up the wires and the bias',
        text: `${[0, 1].map((k) => paren(t.x[k] * p[at.hiddenWeight(k, h)])).join(' + ')} + ${paren(p[b])} = ${num(t.hiddenSum[h])}`,
        from: 1,
      },
      { label: 'Bend it with tanh', text: `tanh(${num(t.hiddenSum[h])}) = ${num(t.hidden[h])}`, from: 1 },
      {
        label: 'Blame: output blame × weight × slope of tanh',
        text: `${num(t.outBlame)} × ${paren(p[at.outWeight(h)])} × ${num(slope)} = ${num(t.hiddenBlame[h], 3)}`,
        from: 3,
      },
      { label: 'New bias', text: update(b), from: 4 },
    ]
  } else {
    title = 'Neuron: guess'
    rows = [
      { label: 'Bias: a number added every time', text: num(p[at.outBias], 3), from: 0 },
      {
        label: 'Forward: add up the wires and the bias',
        text: `${Array.from({ length: HIDDEN }, (_, h) => paren(t.hidden[h] * p[at.outWeight(h)])).join(' + ')} + ${paren(p[at.outBias])} = ${num(t.outSum)}`,
        from: 1,
      },
      { label: 'Squash to 0..1 with sigmoid', text: `sigmoid(${num(t.outSum)}) = ${num(t.guess)}`, from: 1 },
      { label: 'Blame: guess − answer', text: `${num(t.guess)} − ${t.target} = ${num(t.outBlame)}`, from: 3 },
      { label: 'New bias', text: update(at.outBias), from: 4 },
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
