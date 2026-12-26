import { createContext, use, useEffect, useMemo, useRef, useState } from 'react'
import type { WireReading } from '../engine/protocol'
import { num, signed, strongest } from '../format'
import type { Block, Graph } from '../graph/types'
import { BarRow } from './Inside'
import { turns, type Turns } from './pulses'
import type { Training } from './useTraining'

type Live = {
  readings: Record<string, WireReading>
  turns: Turns
  /** Pulses run while training plays, and once after a single step. Null when nothing moves. */
  run: { from: number; repeat: boolean } | null
  /** The largest gradient on any wire. */
  most: number
}

const Context = createContext<Live | null>(null)
export const LiveWires = Context

/** The longest a pulse takes to cross one wire, and to go all the way there and back, in milliseconds. */
const CROSS = 450
const ROUND = 3200

const size = (values: readonly number[]) => values.reduce((top, v) => (Number.isFinite(v) ? Math.max(top, Math.abs(v)) : top), 0)

/** What the wires show now, or null when there is no training to show. */
export function useLiveWires(graph: Graph, order: readonly Block[], training: Training, on: boolean): Live | null {
  const { status, wires, stale, phase } = training
  const [run, setRun] = useState<Live['run']>(null)
  const last = useRef({ step: 0, playing: false })
  const step = status?.step ?? 0
  const playing = !!status?.playing
  const ready = on && !stale && phase === 'ready' && !!status
  useEffect(() => {
    const was = last.current
    last.current = { step, playing }
    if (!ready) setRun(null)
    else if (playing) setRun((r) => (r?.repeat ? r : { from: now(), repeat: true }))
    else if (was.playing) setRun(null)
    else if (step === was.step + 1) setRun({ from: now(), repeat: false })
    else if (step !== was.step) setRun(null)
  }, [ready, step, playing])

  const plan = useMemo(() => turns(graph, order), [graph, order])
  return useMemo(() => {
    if (!ready) return null
    return { readings: wires, turns: plan, run, most: Math.max(0, ...Object.values(wires).map((w) => size(w.back ?? []))) }
  }, [ready, wires, plan, run])
}

export const useIsLive = () => use(Context) !== null

const now = () => Number(document.timeline.currentTime ?? 0)

/** The dots on one wire: values going right, gradients coming back left. */
export function WirePulses({ id, path }: { id: string; path: string }) {
  const live = use(Context)
  const reading = live?.readings[id]
  if (!live?.run || !reading) return null
  const { turns, run, most } = live
  const back = size(reading.back ?? [])
  return (
    <>
      <Pulse path={path} turn={turns.forward[id]} count={turns.count} run={run} radius={5} />
      {/* No gradient, no dot. Otherwise its size compares it with the other wires. */}
      {back > 0 && <Pulse path={path} turn={turns.back[id]} count={turns.count} run={run} radius={2.5 + 3.5 * Math.sqrt(back / most)} back />}
    </>
  )
}

const POINTS = 12

function Pulse({ path, turn, count, run, radius, back = false }: {
  path: string; turn: number; count: number; run: NonNullable<Live['run']>; radius: number; back?: boolean
}) {
  const dot = useRef<SVGCircleElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('d', path)
    const length = line.getTotalLength()
    const frames: Keyframe[] = Array.from({ length: POINTS + 1 }, (_, i) => {
      const { x, y } = line.getPointAtLength(length * (back ? 1 - i / POINTS : i / POINTS))
      return { offset: (turn + i / POINTS) / count, transform: `translate(${x}px, ${y}px)`, opacity: i === 0 || i === POINTS ? 0 : 1 }
    })
    // Hidden until its turn comes, and again afterwards.
    if (turn > 0) frames.unshift({ ...frames[0], offset: 0 })
    if (turn + 1 < count) frames.push({ ...frames.at(-1)!, offset: 1 })
    const animation = dot.current!.animate(frames, { duration: Math.min(CROSS * count, ROUND), iterations: run.repeat ? Infinity : 1 })
    // One clock for every wire, so they stay in turn even if a block is dragged meanwhile.
    animation.startTime = run.from
    return () => animation.cancel()
  }, [path, turn, count, run, back])
  return <circle ref={dot} className={`wire-pulse ${back ? 'back' : ''}`} r={radius} />
}

/** The label on a wire: what it carries and, while there is training to show, the values themselves. */
export function WireLive({ id, label }: { id: string; label: string }) {
  const forward = use(Context)?.readings[id]?.forward
  if (!forward) return label
  if (forward.kind === 'loss') return <>loss <b>{num(forward.value, 3)}</b></>
  if (forward.kind === 'target') return <>answer <b>{num(forward.value, Number.isInteger(forward.value) ? 0 : 2)}</b></>
  return (
    <>
      {label}
      <span className="wire-values">
        {forward.size === 1 ? <b className={forward.values[0] < 0 ? 'neg' : 'pos'}>{signed(forward.values[0])}</b> : <BarRow values={strongest(forward.values, 12)} />}
      </span>
    </>
  )
}
