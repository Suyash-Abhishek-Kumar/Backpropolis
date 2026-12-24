import { useReactFlow } from '@xyflow/react'
import { BLOCKS } from '../graph/blocks'
import { addBlock, freeSpot } from '../graph/edit'
import type { BlockType } from '../graph/types'
import { DRAG_TYPE } from './Canvas'
import { FAMILY } from './describe'
import { useEditor } from './store'

const ORDER: BlockType[] = ['dataset', 'dense', 'activation', 'dropout', 'softmax', 'loss', 'optimizer', 'probe']

export function Palette({ allowed = ORDER }: { allowed?: readonly BlockType[] }) {
  const flow = useReactFlow()
  const { graph, apply, select } = useEditor()

  // Clicking adds the block near the middle of what is on screen.
  const add = (type: BlockType) => {
    const box = document.querySelector('.canvas')!.getBoundingClientRect()
    const at = flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
    const { graph: next, id } = addBlock(graph, type, freeSpot(graph, { x: Math.round(at.x - 80), y: Math.round(at.y - 60) }))
    apply(next)
    select({ kind: 'block', id })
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
