// Which quests are done. Kept in the browser, since there are no accounts, and
// can be saved to a file and opened elsewhere.
import { create } from 'zustand'
import { questById } from './quests'

const SAVED = 'backpropolis.progress'
export const PROGRESS_VERSION = 1

export function toProgressFile(completed: ReadonlySet<string>): string {
  return JSON.stringify({ kind: 'backpropolis-progress', version: PROGRESS_VERSION, completed: [...completed] }, null, 2) + '\n'
}

export function fromProgressFile(text: string): Set<string> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not saved progress: it is not valid JSON.')
  }
  const d = data as { kind?: unknown; version?: unknown; completed?: unknown } | null
  if (typeof d !== 'object' || d === null || d.kind !== 'backpropolis-progress' || !Array.isArray(d.completed)) {
    throw new Error('This file is not saved progress from Backpropolis.')
  }
  if (typeof d.version === 'number' && d.version > PROGRESS_VERSION) {
    throw new Error('This progress was saved by a newer version of Backpropolis.')
  }
  return new Set(d.completed.filter((id): id is string => typeof id === 'string' && !!questById(id)))
}

type Progress = {
  completed: ReadonlySet<string>
  complete: (id: string) => void
  /** Adds progress from a file. Nothing already done is lost. */
  merge: (completed: ReadonlySet<string>) => void
}

function saved(): Set<string> {
  try {
    const text = localStorage.getItem(SAVED)
    if (text) return fromProgressFile(text)
  } catch {
    // Broken or blocked storage means starting fresh.
  }
  return new Set()
}

export const useProgress = create<Progress>()((set, get) => {
  const add = (ids: Iterable<string>) => {
    const completed = new Set([...get().completed, ...ids])
    if (completed.size === get().completed.size) return
    set({ completed })
    try {
      localStorage.setItem(SAVED, toProgressFile(completed))
    } catch {
      // Storage can be full or switched off; progress lasts until the page closes.
    }
  }
  return { completed: saved(), complete: (id) => add([id]), merge: add }
})
