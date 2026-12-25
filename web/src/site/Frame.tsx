import type { ReactNode } from 'react'
import { Link } from './router'

export const REPOSITORY = 'https://github.com/Suyash-Abhishek-Kumar/Backpropolis'

const MENU = [
  { to: '/questbook', title: 'Questbook' },
  { to: '/sandbox', title: 'Sandbox' },
  { to: '/watch', title: 'Watch it learn' },
  { to: '/progress', title: 'Progress' },
  { to: '/about', title: 'How it works' },
]

/** A skyline of neurons: the "polis" in the name. */
export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Backpropolis, home">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
        <path d="M5 25V16M13 25V7M21 25V12" stroke="currentColor" strokeWidth="3" />
        <circle cx="5" cy="13" r="4" fill="var(--neg)" /><circle cx="13" cy="5" r="4" fill="var(--accent)" /><circle cx="21" cy="9.5" r="4" fill="var(--pos)" />
      </svg>
      <span>Backpropolis</span>
    </Link>
  )
}

/** The frame around pages for reading and choosing. Workspaces have their own bar. */
export function Frame({ path, children }: { path: string; children: ReactNode }) {
  return (
    <>
      <header className="site-bar">
        <Brand />
        <nav aria-label="Site">
          {MENU.map((m) => <Link key={m.to} to={m.to} aria-current={m.to === path ? 'page' : undefined}>{m.title}</Link>)}
        </nav>
      </header>
      {children}
      <footer className="site-foot">
        <p>Free and open source. Everything runs in your browser, with no account.</p>
        <a href={REPOSITORY}>Source code on GitHub</a>
      </footer>
    </>
  )
}
