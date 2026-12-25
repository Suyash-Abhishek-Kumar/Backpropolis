import { useCallback, useEffect, useMemo, useState } from 'react'
import { Guided, type Moment } from '../Guided'
import { QuestEditor } from '../editor/Sandbox'
import { createEditorStore, sandboxStore } from '../editor/store'
import { FollowBlame } from './FollowBlame'
import { ManyAnswers } from './ManyAnswers'
import { OneNeuron } from './OneNeuron'
import { RollingDownhill } from './RollingDownhill'
import { updateMet, type Evidence } from './check'
import { useProgress } from './progress'
import { Brand } from '../site/Frame'
import { go, Link } from '../site/router'
import { questById, statusOf, type Play, type Quest } from './quests'
import './quests.css'

export function QuestPage({ id }: { id: string }) {
  const completed = useProgress((s) => s.completed)
  const quest = questById(id)
  // Starting over is simply mounting the quest again.
  const [attempt, setAttempt] = useState(0)
  const status = quest && statusOf(quest, completed)
  if (!quest?.play || status === 'locked') {
    return (
      <main className="quest-missing">
        <Brand />
        <p>{quest ? `"${quest.title}" can't be opened yet.` : 'There is no quest here.'}</p>
        <Link className="button" to="/questbook">Back to the questbook</Link>
      </main>
    )
  }
  return <Playing key={`${id} ${attempt}`} quest={quest} play={quest.play} startOver={() => setAttempt((n) => n + 1)} />
}

function Playing({ quest, play, startOver }: { quest: Quest; play: Play; startOver: () => void }) {
  const [met, setMet] = useState<readonly boolean[]>(() => play.goals.map(() => false))
  const complete = useProgress((s) => s.complete)
  const passed = met.every(Boolean)
  const report = useCallback((evidence: Evidence) => setMet((m) => updateMet(play.goals, m, evidence)), [play])
  useEffect(() => {
    if (passed) complete(quest.id)
  }, [passed, complete, quest.id])

  const bar = (
    <>
      <Link className="crumb" to="/questbook">‹ Questbook</Link>
      <h1 data-chapter={quest.chapter}>{quest.title}</h1>
      <button className="start-over" onClick={startOver}>Start over</button>
    </>
  )
  if (play.where === 'bench') {
    return <OneNeuron play={play} report={report} bar={bar} passed={passed} card={<QuestCard play={play} met={met} passed={passed} />} />
  }
  if (play.where === 'softmax') return <ManyAnswers report={report} bar={bar} card={<QuestCard play={play} met={met} passed={passed} />} />
  if (play.where === 'rolling') return <RollingDownhill report={report} bar={bar} card={<QuestCard play={play} met={met} passed={passed} />} />
  if (play.where === 'trace') return <FollowBlame report={report} bar={bar} card={<QuestCard play={play} met={met} passed={passed} />} />
  return play.where === 'editor'
    ? <InEditor play={play} met={met} passed={passed} report={report} bar={bar} />
    : <InStepThrough play={play} met={met} passed={passed} report={report} bar={bar} />
}

type Inner<W extends Play['where']> = {
  play: Extract<Play, { where: W }>
  met: readonly boolean[]
  passed: boolean
  report: (evidence: Evidence) => void
  bar: React.ReactNode
}

function InEditor({ play, met, passed, report, bar }: Inner<'editor'>) {
  // A quest has its own network, so the sandbox keeps whatever is in it.
  const store = useMemo(() => createEditorStore(play.graph()), [play])
  const toSandbox = () => {
    sandboxStore.getState().apply(store.getState().graph)
    go('/sandbox/build')
  }
  return (
    <QuestEditor store={store} bar={bar} allowedBlocks={play.allowedBlocks} training={play.training} gradients={play.gradients} awake={play.awake} quiet={play.quiet} finalTest={play.finalTest} locked={play.locked} onProgress={report}
      card={<QuestCard play={play} met={met} passed={passed}>
        {play.training && <button onClick={toSandbox}>Copy this network to the sandbox</button>}
      </QuestCard>} />
  )
}

function InStepThrough({ play, met, passed, report, bar }: Inner<'step-through'>) {
  const [seen] = useState(() => ({ phases: new Set<number>(), last: null as Moment | null, wentBack: false }))
  const onMoment = useCallback((now: Moment) => {
    // Only count phases the student stopped in, not ones that flew past.
    if (!now.playing) seen.phases.add(now.phase)
    const { last } = seen
    if (last && !now.restarted && (now.step < last.step || (now.step === last.step && now.phase < last.phase))) seen.wentBack = true
    seen.last = now
    report({ phases: new Set(seen.phases), wentBack: seen.wentBack })
  }, [report, seen])
  return (
    <>
      <header className="toolbar"><Brand />{bar}</header>
      <Guided onMoment={onMoment} card={<QuestCard play={play} met={met} passed={passed} />} />
    </>
  )
}

function QuestCard({ play, met, passed, children }: {
  play: Play; met: readonly boolean[]; passed: boolean; children?: React.ReactNode
}) {
  const [hints, setHints] = useState(0)
  return (
    <section className={`panel quest-play ${passed ? 'passed' : ''}`} aria-label="Quest">
      {!passed && play.story.map((p) => <p key={p}>{p}</p>)}
      <ul className="goals" aria-label="Goals">
        {play.goals.map((g, i) => (
          <li key={g.text} className={met[i] ? 'met' : ''}>
            <span className="tick" aria-hidden>{met[i] ? '✓' : ''}</span>
            <span>
              {g.text}{met[i] && <span className="sr-only"> (done)</span>}
              {met[i] && g.showed && <span className="showed">{g.showed}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div role="status" className="quest-result">
        {passed && (
          <>
            <h3>Quest complete</h3>
            {play.explanation.map((p) => <p key={p}>{p}</p>)}
          </>
        )}
      </div>
      {passed ? (
        <div className="row">
          <Link className="button primary" to="/questbook">Back to the questbook</Link>
          {children}
        </div>
      ) : (
        <>
          {hints > 0 && <ol className="hints">{play.hints.slice(0, hints).map((h) => <li key={h}>{h}</li>)}</ol>}
          {hints < play.hints.length && (
            <button onClick={() => setHints(hints + 1)}>{hints === 0 ? 'Show a hint' : `Another hint (${hints} of ${play.hints.length} shown)`}</button>
          )}
        </>
      )}
    </section>
  )
}
