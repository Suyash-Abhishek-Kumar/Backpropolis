// Real addresses, such as /questbook, without loading the whole site again.
import { useSyncExternalStore, type ComponentProps, type MouseEvent } from 'react'
import { tidy } from './pages'

/** Where the site lives, such as "/Backpropolis" on GitHub Pages. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
window.addEventListener('popstate', tell)

const here = () => tidy(location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname)
export const address = (path: string) => BASE + path

export const usePath = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, here)

export function go(path: string) {
  if (path !== here()) history.pushState(null, '', address(path))
  tell()
}

export function Link({ to, onClick, ...rest }: Omit<ComponentProps<'a'>, 'href'> & { to: string }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    // Leave "open in a new tab" and the like to the browser.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    go(to)
  }
  return <a href={address(to)} onClick={click} {...rest} />
}
