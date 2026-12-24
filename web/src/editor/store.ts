import { createContext, useContext } from 'react'
import { createStore, useStore } from 'zustand'
import { fromFile, toFile } from '../graph/file'
import type { Graph } from '../graph/types'
import { DEFAULT_STARTER } from './starters'

export type Selection = { kind: 'block'; id: string } | { kind: 'wire'; id: string } | null

type Editor = {
  graph: Graph
  past: Graph[]
  future: Graph[]
  selection: Selection
  /** A short message, such as why a wire was refused. */
  notice: string | null
  /**
   * Replace the graph, keeping the old one for undo. Changes with the same
   * `merge` key in a row (typing in one field) become one undo step.
   */
  apply: (graph: Graph, merge?: string) => void
  undo: () => void
  redo: () => void
  select: (selection: Selection) => void
  notify: (notice: string | null) => void
}

const SAVED = 'backpropolis.sandbox'
const HISTORY = 200

function savedGraph(): Graph {
  try {
    const text = localStorage.getItem(SAVED)
    if (text) return fromFile(text)
  } catch {
    // A broken save is ignored; the starter takes its place.
  }
  return DEFAULT_STARTER.graph()
}

/** One network being edited, with its own undo history. */
export function createEditorStore(graph: Graph) {
  let lastMerge: string | undefined
  return createStore<Editor>()((set, get) => ({
    graph,
    past: [],
    future: [],
    selection: null,
    notice: null,
    apply: (graph, merge) => {
      const { graph: old, past } = get()
      if (graph === old) return
      const together = merge !== undefined && merge === lastMerge
      lastMerge = merge
      set({ graph, past: together ? past : [...past, old].slice(-HISTORY), future: [], notice: null })
    },
    undo: () => {
      const { past, graph, future } = get()
      if (!past.length) return
      lastMerge = undefined
      set({ graph: past.at(-1)!, past: past.slice(0, -1), future: [graph, ...future], notice: null })
    },
    redo: () => {
      const { past, graph, future } = get()
      if (!future.length) return
      lastMerge = undefined
      set({ graph: future[0], past: [...past, graph], future: future.slice(1), notice: null })
    },
    select: (selection) => {
      lastMerge = undefined
      set({ selection })
    },
    notify: (notice) => set({ notice }),
  }))
}
export type EditorStore = ReturnType<typeof createEditorStore>

export const sandboxStore = createEditorStore(savedGraph())

/** The network the editor on screen is showing: the sandbox's, or a quest's. */
export const EditorContext = createContext<EditorStore>(sandboxStore)
export const useEditor = () => useStore(useContext(EditorContext))

// Keep the sandbox between visits.
sandboxStore.subscribe((state, previous) => {
  if (state.graph === previous.graph) return
  try {
    localStorage.setItem(SAVED, toFile(state.graph))
  } catch {
    // Storage can be full or switched off; the sandbox still works.
  }
})
