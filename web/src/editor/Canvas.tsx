import {
  Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, Position, ReactFlow, useReactFlow,
  type Connection, type Edge, type EdgeProps, type Node, type NodeChangeset, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { BLOCKS } from '../graph/blocks'
import { addBlock, connect, moveBlock, wireId } from '../graph/edit'
import type { Block, BlockType, Graph } from '../graph/types'
import { pinKey, type Problem, type Validation } from '../graph/validate'
import type { Picture as PictureData, Reading } from '../engine/protocol'
import { FAMILY, parametersOf, shapeLabel, summary, title } from './describe'
import { Bars } from './Inside'
import { Picture } from '../viz/Picture'
import { useIsLive, WireLive, WirePulses } from './LiveWires'
import { dataSeenBy } from './preview'
import { useEditor } from './store'

export const DRAG_TYPE = 'application/x-backpropolis-block'

type Pin = { pin: string; kind: string; note?: string; missing?: boolean }
type BlockData = {
  block: Block
  summary: string
  level: Problem['level'] | null
  inputs: Pin[]
  outputs: Pin[]
  reading: Reading | null
  /** The examples a Probe sees on a Dataset's wire, before anything can train. */
  points: PictureData | null
}
type BlockNode = Node<BlockData, 'block'>
type WireData = { label: string; problem: string | null }
type WireEdge = Edge<WireData, 'wire'>

function BlockView({ data, selected }: NodeProps<BlockNode>) {
  const { block, level } = data
  return (
    <div className={`block family-${FAMILY[block.type]} ${level ?? ''} ${selected ? 'selected' : ''}`}>
      <div className="block-head">
        <span>{title(block)}</span>
        {level && <span className="flag" title={level === 'error' ? 'Has a problem' : 'Has a warning'}>{level === 'error' ? '✕' : '!'}</span>}
      </div>
      <div className="block-body">
        {block.type === 'probe' && data.reading ? <Bars reading={data.reading} />
          : data.points ? <Picture picture={data.points} view={null} label="The examples on this wire" /> : data.summary}
      </div>
      {(data.inputs.length > 0 || data.outputs.length > 0) && (
        <div className="pins">
          <div>
            {data.inputs.map((p) => (
              <div key={p.pin} className={`pin in kind-${p.kind} ${p.missing ? 'missing' : ''}`}>
                <Handle type="target" position={Position.Left} id={p.pin} />
                <span>{p.pin}</span>
              </div>
            ))}
          </div>
          <div>
            {data.outputs.map((p) => (
              <div key={p.pin} className={`pin out kind-${p.kind}`} title={p.note}>
                <span>{p.pin}</span>
                <Handle type="source" position={Position.Right} id={p.pin} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function WireView({ id, data, selected, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }: EdgeProps<WireEdge>) {
  const [path, x, y] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
  const bad = !!data?.problem
  const live = useIsLive() && !bad
  // On a level wire, live labels hang below, so the dots can be seen going by.
  const below = live && Math.abs(targetY - sourceY) < 50
  return (
    <>
      <BaseEdge id={id} path={path} className={`wire-line ${bad ? 'bad' : ''} ${selected ? 'selected' : ''}`} interactionWidth={16} />
      {!bad && <WirePulses id={id} path={path} />}
      <EdgeLabelRenderer>
        <div className={`wire-label ${bad ? 'bad' : ''} ${selected ? 'selected' : ''}`} title={data?.problem ?? undefined}
          style={{ transform: `translate(-50%, ${below ? '9px' : '-50%'}) translate(${x}px, ${y}px)` }}>
          {bad ? `✕ ${data.label}` : <WireLive id={id} label={data?.label ?? ''} />}
        </div>
      </EdgeLabelRenderer>
    </>
  )
}

const nodeTypes = { block: BlockView }
const edgeTypes = { wire: WireView }

function toNodes(graph: Graph, validation: Validation, selected: string | null, previous: BlockNode[], probes: Record<string, Reading>): BlockNode[] {
  return graph.blocks.map((block, i) => {
    const old = previous.find((n) => n.id === block.id)
    const mine = validation.problems.filter((p) => p.block === block.id)
    const level = mine.some((p) => p.level === 'error') ? 'error' : mine.length ? 'warning' : null
    const def = BLOCKS[block.type]
    const data: BlockData = {
      block,
      reading: probes[block.id] ?? null,
      points: block.type === 'probe' && !validation.ok ? dataSeenBy(graph, block.id) : null,
      summary: summary(block, parametersOf(block, graph, validation)),
      level,
      inputs: Object.entries(def.inputs).map(([pin, kind]) => ({
        pin, kind, missing: !graph.wires.some((w) => w.to.block === block.id && w.to.pin === pin),
      })),
      outputs: Object.entries(def.outputs).map(([pin, kind]) => ({
        pin, kind, note: shapeLabel(validation.shapes.get(pinKey(block.id, pin))),
      })),
    }
    return {
      ...old,
      id: block.id,
      type: 'block',
      position: block.position ?? { x: i * 40, y: i * 40 },
      data,
      selected: block.id === selected,
    }
  })
}

export function Canvas({ hidden, graph, validation, probes }: { hidden?: boolean; graph: Graph; validation: Validation; probes: Record<string, Reading> }) {
  const { apply, select, notify, selection } = useEditor()
  const flow = useReactFlow()
  const selectedBlock = selection?.kind === 'block' ? selection.id : null
  const [nodes, setNodes] = useState<BlockNode[]>(() => toNodes(graph, validation, selectedBlock, [], probes))

  useEffect(() => {
    setNodes((previous) => toNodes(graph, validation, selectedBlock, previous, probes))
  }, [graph, validation, selectedBlock, probes])

  const edges = useMemo<WireEdge[]>(() => graph.wires.map((w) => {
    const id = wireId(w)
    const problem = validation.problems.find((p) => p.level === 'error' && p.wire && wireId(p.wire) === id)
    return {
      id,
      type: 'wire',
      source: w.from.block,
      sourceHandle: w.from.pin,
      target: w.to.block,
      targetHandle: w.to.pin,
      selected: selection?.kind === 'wire' && selection.id === id,
      data: { label: shapeLabel(validation.shapes.get(pinKey(w.from.block, w.from.pin))), problem: problem?.message ?? null },
    }
  }), [graph, validation, selection])

  const onConnect = (c: Connection) => {
    if (!c.sourceHandle || !c.targetHandle) return
    const result = connect(graph, { from: { block: c.source, pin: c.sourceHandle }, to: { block: c.target, pin: c.targetHandle } })
    if ('refused' in result) notify(result.refused)
    else apply(result.graph)
  }

  const onDrop = (e: DragEvent) => {
    const type = e.dataTransfer.getData(DRAG_TYPE) as BlockType
    if (!Object.hasOwn(BLOCKS, type)) return
    e.preventDefault()
    const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const { graph: next, id } = addBlock(graph, type, { x: at.x - 80, y: at.y - 30 })
    apply(next)
    select({ kind: 'block', id })
  }

  return (
    <div className={`canvas ${hidden ? 'behind' : ''}`} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={onDrop}>
      <ReactFlow<BlockNode, WireEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={(changes: NodeChangeset<BlockNode>) => setNodes((n) => changes.applyTo(n))}
        onNodeDragStart={(_, node) => select({ kind: 'block', id: node.id })}
        onNodeDragStop={(_, _node, moved) => {
          let next = graph
          for (const n of moved) next = moveBlock(next, n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) })
          apply(next)
        }}
        onNodeClick={(_, node) => select({ kind: 'block', id: node.id })}
        onEdgeClick={(_, edge) => select({ kind: 'wire', id: edge.id })}
        onPaneClick={() => select(null)}
        onConnect={onConnect}
        deleteKeyCode={null}
        multiSelectionKeyCode={null}
        selectionKeyCode={null}
        fitView
        fitViewOptions={{ padding: '40px', maxZoom: 1 }}
        minZoom={0.25}
        maxZoom={2}
      >
        <Background color="#2a2f38" gap={22} size={1.5} />
        <Controls showInteractive={false} position="top-right" orientation="horizontal" />
      </ReactFlow>
    </div>
  )
}
