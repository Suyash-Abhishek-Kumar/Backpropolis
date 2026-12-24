import { useRef, useState, type ReactNode } from 'react'
import { CARD, HEADINGS, LATER_Y, LINES, MAP, placeOf } from './layout'
import { fromProgressFile, toProgressFile, useProgress } from './progress'
import { CHAPTERS, LATER_CHAPTERS, pathTo, questById, QUESTS, statusOf, type Quest, type QuestStatus } from './quests'
import './quests.css'

const TYPE = { tutorial: 'Tutorial', concept: 'Concept', challenge: 'Challenge', boss: 'Boss' }
const LOCK = (
  <svg width="12" height="14" viewBox="0 0 12 14"><path d="M3 6V4a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect y="6" width="12" height="8" rx="1.5" fill="currentColor" /></svg>
)
const STATUS: Record<QuestStatus, { icon: ReactNode; text: string }> = {
  complete: { icon: '✓', text: 'Done' },
  available: { icon: '▶', text: 'Ready to play' },
  coming: { icon: '…', text: 'Not built yet' },
  locked: { icon: LOCK, text: 'Locked' },
}

export function Questbook() {
  const { completed, merge } = useProgress()
  const [hovered, setHovered] = useState<string | null>(null)
  const [selected, setSelected] = useState(() =>
    // Coming back from a quest, the next one is already picked.
    (QUESTS.find((q) => statusOf(q, completed) === 'available') ?? QUESTS.find((q) => statusOf(q, completed) === 'coming') ?? QUESTS[0]).id)
  const [message, setMessage] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const path = hovered ? pathTo(hovered) : null
  const main = QUESTS.filter((q) => !q.optional)

  const save = () => {
    const url = URL.createObjectURL(new Blob([toProgressFile(completed)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'progress.backpropolis.json'
    a.click()
    URL.revokeObjectURL(url)
  }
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
    <div className="questbook">
      <div className="quest-map-scroll">
        <div className={`quest-map ${path ? 'tracing' : ''}`} style={{ width: MAP.width, height: MAP.height }}>
          <svg width={MAP.width} height={MAP.height} aria-hidden>
            {LINES.map((l) => (
              <path key={`${l.from}>${l.to}`} d={l.path} className={[
                'quest-line',
                l.optional ? 'optional' : '',
                completed.has(l.from) ? 'done' : '',
                path?.has(l.from) && path.has(l.to) ? 'on-path' : '',
              ].join(' ')} />
            ))}
          </svg>
          {CHAPTERS.map((c, i) => (
            <h2 key={c.title} className="chapter-title" style={{ top: HEADINGS[i] }}>
              {i}. {c.title} <span className="dim small">{c.about}</span>
            </h2>
          ))}
          {QUESTS.map((q) => (
            <Card key={q.id} quest={q} status={statusOf(q, completed)} selected={q.id === selected} onPath={!!path?.has(q.id)}
              onPick={() => setSelected(q.id)} onHover={(on) => setHovered(on ? q.id : null)} />
          ))}
          <p className="map-later dim small" style={{ top: LATER_Y }}>Coming later: {LATER_CHAPTERS.join(', ')}</p>
        </div>
      </div>
      <aside className="quest-side">
        <Details quest={questById(selected)!} completed={completed} />
        <section className="panel progress-panel">
          <h2>Your progress</h2>
          <p>{main.filter((q) => completed.has(q.id)).length} of {main.length} main quests done</p>
          <p className="dim small">Kept in this browser. Save it to a file to move it to another one.</p>
          <div className="row">
            <button onClick={save} disabled={completed.size === 0}>Save to file</button>
            <button onClick={() => file.current?.click()}>Open…</button>
            <input ref={file} type="file" accept=".json,application/json" hidden
              onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {message && <p className="small" role="status">{message}</p>}
        </section>
      </aside>
    </div>
  )
}

function Card({ quest, status, selected, onPath, onPick, onHover }: {
  quest: Quest; status: QuestStatus; selected: boolean; onPath: boolean; onPick: () => void; onHover: (on: boolean) => void
}) {
  const { x, y } = placeOf(quest.id)
  return (
    <button
      className={`quest-card ${quest.type} ${status} ${quest.optional ? 'optional' : ''} ${selected ? 'selected' : ''} ${onPath ? 'on-path' : ''}`}
      style={{ left: x, top: y, width: CARD.width, height: CARD.height }}
      aria-pressed={selected}
      aria-label={`${quest.title}. ${TYPE[quest.type]}${quest.optional ? ', side quest' : ''}. ${STATUS[status].text}.`}
      onClick={onPick} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)} onBlur={() => onHover(false)}>
      <span className="quest-icon" aria-hidden>{STATUS[status].icon}</span>
      <span>
        <strong>{quest.title}</strong>
        <span className="quest-kind">{TYPE[quest.type]}{quest.optional ? ' · side quest' : quest.final ? ' · final' : ''}</span>
      </span>
    </button>
  )
}

function Details({ quest, completed }: { quest: Quest; completed: ReadonlySet<string> }) {
  const status = statusOf(quest, completed)
  const missing = quest.requires.filter((id) => !completed.has(id)).map((id) => questById(id)!.title)
  return (
    <section className="panel quest-details" aria-live="polite">
      <p className="dim small">Chapter {quest.chapter} · {TYPE[quest.type]}{quest.optional ? ' · side quest' : ''} · {STATUS[status].text}</p>
      <h2>{quest.title}</h2>
      <p>{quest.summary}</p>
      {status === 'locked' && <p className="dim">Finish first: {missing.join(', ')}.</p>}
      {status === 'coming' && <p className="dim">You have reached the end of what is built so far. This quest is next. The sandbox is always open.</p>}
      {status === 'complete' && quest.play && (
        <div className="learned">
          <h3>What you learned</h3>
          {quest.play.explanation.map((p) => <p key={p}>{p}</p>)}
        </div>
      )}
      {quest.play && status !== 'locked' && (
        <a className="button primary" href={`#quest/${quest.id}`}>{status === 'complete' ? 'Play again' : 'Start'}</a>
      )}
    </section>
  )
}
