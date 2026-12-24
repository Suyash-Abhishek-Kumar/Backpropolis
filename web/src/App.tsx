import { useEffect, useState } from 'react'
import { Sandbox } from './editor/Sandbox'
import { Guided } from './Guided'

const PAGES = [
  { id: 'sandbox', title: 'Sandbox', page: Sandbox },
  { id: 'guided', title: 'Watch it learn', page: Guided },
] as const

const current = () => PAGES.find((p) => `#${p.id}` === location.hash) ?? PAGES[0]

export function App() {
  const [page, setPage] = useState(current)
  useEffect(() => {
    const onHash = () => setPage(current())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const Page = page.page
  return (
    <div className="shell">
      <nav className="topbar">
        <h1>Backpropolis</h1>
        {PAGES.map((p) => (
          <a key={p.id} href={`#${p.id}`} aria-current={p.id === page.id ? 'page' : undefined}>{p.title}</a>
        ))}
      </nav>
      <Page />
    </div>
  )
}
