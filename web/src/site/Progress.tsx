import { useRef, useState } from 'react'
import { fromProgressFile, toProgressFile, useProgress } from '../quests/progress'
import { CHAPTERS, QUESTS } from '../quests/quests'
import { download } from './download'
import { Link } from './router'

export function Progress() {
  const { completed, merge } = useProgress()
  const [message, setMessage] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const main = QUESTS.filter((q) => !q.optional)
  const done = main.filter((q) => completed.has(q.id)).length

  const open = async (chosen: File | undefined) => {
    if (!chosen) return
    try {
      merge(fromProgressFile(await chosen.text()))
      setMessage('Progress added.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <main className="wide page">
      <h1>Your progress</h1>
      <p className="lead">{done} of {main.length} main quests done</p>
      <progress value={done} max={main.length} aria-label="Main quests done" />

      <div className="notebook">
        {CHAPTERS.map((c, i) => {
          const quests = QUESTS.filter((q) => q.chapter === i && q.play)
          return (
            <section key={c.title} data-chapter={i}>
              <h2>{c.title}</h2>
              <ul>
                {quests.map((q) => (
                  <li key={q.id}>
                    {completed.has(q.id) ? (
                      <details>
                        <summary><span className="tick" aria-hidden>✓</span>{q.title}<span className="sr-only"> (done)</span></summary>
                        {q.play!.explanation.map((p) => <p key={p}>{p}</p>)}
                        <Link to={`/questbook/${q.id}`}>Play again</Link>
                      </details>
                    ) : <span className="undone"><span className="tick" aria-hidden />{q.title}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <section className="move">
        <h2>Move your progress</h2>
        <p>Progress is kept in this browser only. Save it to a file to carry on somewhere else.</p>
        <div className="row">
          <button onClick={() => download('progress.backpropolis.json', toProgressFile(completed), 'application/json')} disabled={completed.size === 0}>Save to file</button>
          <button onClick={() => file.current?.click()}>Open a file…</button>
          <input ref={file} type="file" accept=".json,application/json" hidden
            onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        {message && <p role="status">{message}</p>}
      </section>
    </main>
  )
}
