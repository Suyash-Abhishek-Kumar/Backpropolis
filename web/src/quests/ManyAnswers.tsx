import { useState, type ReactNode } from 'react'
import { Brand } from '../site/Frame'
import { num } from '../format'
import type { Evidence } from './check'
import { Slider } from './OneNeuron'
import { ANIMALS, RIGHT, shifted, softmax, START, type Scores } from './softmax'

const SURE = 0.9
const percent = (v: number) => `${(v * 100).toFixed(1)}%`

type Props = { card: ReactNode; bar: ReactNode; report: (evidence: Evidence) => void }

/** Turn three scores by hand and watch softmax share out 100%. */
export function ManyAnswers({ card, bar, report }: Props) {
  const [scores, setScores] = useState<Scores>(START)
  /** The scores that first made it sure enough. The second goal is to match their probabilities. */
  const [kept, setKept] = useState<Scores | null>(null)
  const { powers, total, shares } = softmax(scores)
  const target = kept && softmax(kept).shares

  const settle = () => {
    report({ sureOfRight: shares[RIGHT], shiftedScores: !!kept && shifted(kept, scores) })
    if (!kept && shares[RIGHT] >= SURE) setKept(scores)
  }

  return (
    <>
      <header className="toolbar"><Brand />{bar}</header>
      <div className="bench">
        <div className="panel many">
          <h2>A picture of a cat. The network gives each answer a score.</h2>
          <div className="knobs">
            {ANIMALS.map((name, i) => (
              <Slider key={name} label={name} value={scores[i]} onSettle={settle}
                onMove={(v) => setScores((s) => s.map((old, j) => (j === i ? v : old)) as unknown as Scores)} />
            ))}
          </div>
          <table className="slopes many-table">
            <thead><tr><th>Answer</th><th>Score</th><th>e to the score</th><th>Share of the total</th><th>Probability</th></tr></thead>
            <tbody>
              {ANIMALS.map((name, i) => (
                <tr key={name}>
                  <th scope="row">{name}{i === RIGHT && <span className="good"> ✓ right answer</span>}</th>
                  <td>{num(scores[i], 1)}</td>
                  <td>{num(powers[i])}</td>
                  <td>{num(powers[i])} ÷ {num(total)}</td>
                  <td>
                    <span className="share">
                      <span className="track"><span style={{ width: percent(shares[i]) }} />{target && <i style={{ left: percent(target[i]) }} />}</span>
                      <output>{percent(shares[i])}</output>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Loss = −ln({num(shares[RIGHT], 3)}) = <b>{num(-Math.log(shares[RIGHT]), 3)}</b> <span className="dim">Only the right answer's probability counts.</span></p>
          <p role="status" className="bench-feedback">
            {target && kept && <>Marked on the bars: {ANIMALS.map((name, i) => `${name} ${percent(target[i])}`).join(', ')}. The scores were {kept.map((s) => num(s, 1)).join(', ')}. Can other scores give the same result?</>}
          </p>
        </div>
        <aside>{card}</aside>
      </div>
    </>
  )
}
