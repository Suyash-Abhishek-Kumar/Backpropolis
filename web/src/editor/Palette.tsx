import { useReactFlow } from '@xyflow/react'
import { BLOCKS } from '../graph/blocks'
import { addBlock, freeSpot, nearestSpot } from '../graph/edit'
import type { BlockType } from '../graph/types'
import { DRAG_TYPE } from './Canvas'
import { FAMILY } from './describe'
import { useEditor } from './store'

const ORDER: BlockType[] = ['dataset', 'dense', 'activation', 'dropout', 'softmax', 'loss', 'optimizer', 'probe']

export function Palette({ allowed = ORDER }: { allowed?: readonly BlockType[] }) {
  const flow = useReactFlow()
  const { graph, selection, apply, select } = useEditor()

  // Clicking adds the block to the right of the selected one, so a row of clicks
  // makes a row of blocks. With nothing selected it goes near the middle.
  const add = (type: BlockType) => {
    const box = document.querySelector('.canvas')!.getBoundingClientRect()
    const at = flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
    const beside = selection?.kind === 'block' ? graph.blocks.find((b) => b.id === selection.id)?.position : undefined
    const spot = beside ? freeSpot(graph, { x: beside.x + 230, y: beside.y })
      : nearestSpot(graph, { x: Math.round(at.x - 85), y: Math.round(at.y - 50) })
    const { graph: next, id } = addBlock(graph, type, spot)
    apply(next)
    select({ kind: 'block', id })
    const from = flow.flowToScreenPosition(spot), to = flow.flowToScreenPosition({ x: spot.x + 170, y: spot.y + 110 })
    if (from.x < box.left || from.y < box.top || to.x > box.right || to.y > box.bottom) {
      // Wait for the new block to be measured before framing everything.
      setTimeout(() => flow.fitView({ padding: '40px', maxZoom: 1 }), 50)
    }
  }

  return (
    <nav className="palette" aria-label="Blocks">
      <h2>Blocks</h2>
      <p className="dim small">Drag onto the canvas, or click.</p>
      {ORDER.filter((type) => allowed.includes(type)).map((type) => (
        <button key={type} className={`palette-item family-${FAMILY[type]}`} draggable title={BLOCKS[type].help}
          onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, type); e.dataTransfer.effectAllowed = 'copy' }}
          onClick={() => add(type)}>
          {BLOCKS[type].title}
        </button>
      ))}
    </nav>
  )
}
