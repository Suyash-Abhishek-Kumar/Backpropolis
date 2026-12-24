// Where each quest sits on the map, and how the lines between them run.
import { QUESTS, type Quest } from './quests'

export const CARD = { width: 190, height: 58 }
export const MAP = { width: 960, height: 930 }
const LEFT = 44, COLUMN = 236
/** Lines into a new chapter run down this margin. */
const MARGIN = 18

/** The top of each chapter's heading. */
export const HEADINGS = [0, 142, 382, 622]
export const LATER_Y = 890

/** Column, and the top edge. Side quests sit off the main line. */
const PLACES: Record<string, [column: number, y: number]> = {
  'first-wire': [0, 32], 'press-play': [1, 32], 'step-and-rewind': [2, 32],
  'rolling-downhill': [3, 174],
  'weighted-sum': [0, 272], 'how-wrong': [1, 272], downhill: [2, 272], 'too-much-energy': [3, 272],
  copycats: [0, 414], 'dead-neurons': [2, 414],
  'straight-line': [0, 512], 'follow-the-blame': [1, 512], 'silent-layers': [2, 512], spiral: [3, 512],
  'hold-some-back': [0, 654], memorizer: [1, 654], 'read-the-digits': [2, 654],
  'many-answers': [0, 736], 'squashed-twice': [1, 814],
}

export function placeOf(id: string): { x: number; y: number } {
  const place = PLACES[id]
  if (!place) throw new Error(`Quest "${id}" has no place on the map.`)
  return { x: LEFT + place[0] * COLUMN, y: place[1] }
}

export type Line = { from: string; to: string; optional: boolean; path: string }

function lineBetween(from: Quest, to: Quest): string {
  const a = placeOf(from.id), b = placeOf(to.id)
  const { width: w, height: h } = CARD
  const middle = (p: { y: number }) => p.y + h / 2
  // Into another chapter: under the row, down the margin, in from the left.
  if (from.chapter !== to.chapter) return `M${a.x + w / 2} ${a.y + h}V${a.y + h + 18}H${MARGIN}V${middle(b)}H${b.x}`
  if (a.y === b.y) return `M${a.x + w} ${middle(a)}H${b.x}`
  // To a side quest: up or down first, then across to its nearest side.
  if (to.optional) return `M${a.x + w / 2} ${b.y < a.y ? a.y : a.y + h}V${middle(b)}H${b.x < a.x ? b.x + w : b.x}`
  // Back to the main line: across first, then into its bottom or top.
  return `M${a.x + w} ${middle(a)}H${b.x + w / 2}V${b.y < a.y ? b.y + h : b.y}`
}

export const LINES: Line[] = QUESTS.flatMap((to) => to.requires.map((id) => {
  const from = QUESTS.find((q) => q.id === id)
  if (!from) throw new Error(`"${to.id}" requires "${id}", which does not exist.`)
  return { from: id, to: to.id, optional: !!to.optional, path: lineBetween(from, to) }
}))
