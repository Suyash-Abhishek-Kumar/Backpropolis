import { lazy, Suspense, useEffect, useRef } from 'react'
import { About } from './site/About'
import { Frame } from './site/Frame'
import { Home } from './site/Home'
import { pageAt } from './site/pages'
import { Progress } from './site/Progress'
import { Link, usePath } from './site/router'

const Questbook = lazy(() => import('./quests/Questbook').then((m) => ({ default: m.Questbook })))
const QuestPage = lazy(() => import('./quests/QuestPage').then((m) => ({ default: m.QuestPage })))
const Networks = lazy(() => import('./site/Networks').then((m) => ({ default: m.Networks })))
const Sandbox = lazy(() => import('./editor/Sandbox').then((m) => ({ default: m.Sandbox })))
const Guided = lazy(() => import('./Guided').then((m) => ({ default: m.Guided })))

const QUEST = '/questbook/'
const VIEWS = { '/sandbox/build': 'build', '/sandbox/train': 'train', '/sandbox/code': 'code' } as const

export function App() {
  const path = usePath()
  useEffect(() => { document.title = pageAt(path).title }, [path])

  const view = VIEWS[path as keyof typeof VIEWS]
  // Build, Train and Code are three views of one network, so training carries on between them.
  const page = view ? 'editor' : path
  const top = useRef<HTMLDivElement>(null)
  const shown = useRef(page)
  useEffect(() => {
    if (shown.current === page) return
    shown.current = page
    window.scrollTo(0, 0)
    top.current?.focus()
  }, [page])

  const quest = path.startsWith(QUEST) ? path.slice(QUEST.length) : null
  return (
    <div className="shell" ref={top} tabIndex={-1}>
      <Suspense fallback={<p className="opening">Opening…</p>}>
        {view ? <Sandbox view={view} />
          : quest !== null ? <QuestPage key={quest} id={quest} />
            : <Frame path={path}>{content(path)}</Frame>}
      </Suspense>
    </div>
  )
}

function content(path: string) {
  switch (path) {
    case '/': return <Home />
    case '/questbook': return <Questbook />
    case '/progress': return <Progress />
    case '/sandbox': return <Networks />
    case '/watch': return <Guided />
    case '/about': return <About />
    default: return (
      <main className="wide page">
        <h1>There is no page here</h1>
        <p>The address may be mistyped, or the page may have moved.</p>
        <p><Link className="button primary" to="/">Go to the home page</Link></p>
      </main>
    )
  }
}
