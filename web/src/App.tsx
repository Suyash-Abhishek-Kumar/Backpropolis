import { useEffect, useState } from 'react'
import { Sandbox } from './editor/Sandbox'
import { Guided } from './Guided'
import { Questbook } from './quests/Questbook'
import { QuestPage } from './quests/QuestPage'

const PAGES = [
  { id: 'questbook', title: 'Questbook', page: Questbook },
  { id: 'sandbox', title: 'Sandbox', page: Sandbox },
  { id: 'guided', title: 'Watch it learn', page: Guided },
] as const

const QUEST = '#quest/'

export function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const onHash = () => setHash(location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const quest = hash.startsWith(QUEST) ? hash.slice(QUEST.length) : null
  const page = PAGES.find((p) => `#${p.id}` === hash) ?? PAGES[0]
  const Page = page.page
  return (
    <div className="shell">
      <nav className="topbar">
        <h1>Backpropolis</h1>
        {PAGES.map((p) => (
          <a key={p.id} href={`#${p.id}`} aria-current={p.id === page.id ? 'page' : undefined}>{p.title}</a>
        ))}
      </nav>
      {quest === null ? <Page /> : <QuestPage key={quest} id={quest} />}
    </div>
  )
}
