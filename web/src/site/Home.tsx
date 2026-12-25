import { useProgress } from '../quests/progress'
import { CHAPTERS, QUESTS, statusOf } from '../quests/quests'
import { LiveDemo } from './LiveDemo'
import { Link } from './router'

export function Home() {
  const completed = useProgress((s) => s.completed)
  const main = QUESTS.filter((q) => !q.optional)
  const next = main.find((q) => q.play && statusOf(q, completed) === 'available')
  return (
    <main className="home">
      <section className="hero">
        <div className="hero-text">
          <h1>See how a neural network learns</h1>
          <p>Wire one up from blocks, train it, and stop at any step to check the numbers behind every weight.</p>
          <div className="row">
            {next
              ? <Link className="button primary big" to={`/questbook/${next.id}`}>{completed.size ? `Continue: ${next.title}` : 'Start the first quest'}</Link>
              : <Link className="button primary big" to="/sandbox">Build your own network</Link>}
            <Link className="button big" to="/questbook">See the map</Link>
          </div>
        </div>
        <LiveDemo />
      </section>

      <section className="route-band">
        <div className="wide">
          <h2>Four chapters, from one neuron to reading handwriting</h2>
          <ol className="route">
            {CHAPTERS.map((c, i) => (
              <li key={c.title} data-chapter={i}>
                <span className="stations" aria-hidden>
                  {main.filter((q) => q.chapter === i).map((q) => <i key={q.id} className={completed.has(q.id) ? 'done' : ''} />)}
                </span>
                <h3>{c.title}</h3>
                <p>{c.about}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="wide ways">
        <div>
          <h2>Build anything in the sandbox</h2>
          <p>Drag in layers, wire them together, and train on moons, spirals or handwritten digits. When it works, take it with you as a PyTorch script.</p>
          <Link className="button" to="/sandbox">Open the sandbox</Link>
        </div>
        <div>
          <h2>Slow one step right down</h2>
          <p>Follow a single example forward through the network, see how wrong the guess is, then watch the blame flow back to every weight.</p>
          <Link className="button" to="/watch">Watch it learn</Link>
        </div>
      </section>
    </main>
  )
}
