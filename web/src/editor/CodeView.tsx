import { useEffect, useMemo, useRef, useState } from 'react'
import { asText, toPyTorch } from '../export/pytorch'
import type { Graph } from '../graph/types'
import type { Validation } from '../graph/validate'
import { download } from '../site/download'
import { useEditor } from './store'

/** The network as a PyTorch script. Lines and blocks point to each other. */
export function CodeView({ graph, validation }: { graph: Graph; validation: Validation }) {
  const { selection, select, notify } = useEditor()
  const [copied, setCopied] = useState<string | null>(null)
  const lines = useMemo(() => (validation.ok ? toPyTorch(graph) : null), [graph, validation])
  // Arriving with a block selected: show where it is.
  const page = useRef<HTMLPreElement>(null)
  useEffect(() => { void page.current?.querySelector('.line.on')?.scrollIntoView({ block: 'center' }) }, [])
  if (!lines) {
    return (
      <section className="canvas code-view" aria-label="PyTorch code">
        <p className="code-empty">The code appears once the network is complete. {validation.problems.find((p) => p.level === 'error')?.message}</p>
      </section>
    )
  }
  const text = asText(lines)
  const chosen = selection?.kind === 'block' ? selection.id : null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
    } catch {
      notify("The browser didn't allow copying. Download the file instead.")
    }
  }
  return (
    <section className="canvas code-view" aria-label="PyTorch code">
      <div className="code-bar">
        <span className="dim small">The same network in PyTorch, as a script you can run. Click a line to see its block's settings.</span>
        <button onClick={() => void copy()}>{copied === text ? 'Copied' : 'Copy'}</button>
        <button onClick={() => download('network.py', text, 'text/x-python')}>Download network.py</button>
      </div>
      <pre ref={page}><code>
        {lines.map(({ text, block }, i) => {
          const hash = text.search(/(^|\s)#/)
          return (
            <span key={i} className={`line ${block ? 'linked' : ''} ${block && block === chosen ? 'on' : ''}`}
              onClick={() => { if (block && getSelection()?.isCollapsed) select({ kind: 'block', id: block }) }}>
              {hash < 0 ? text : <>{text.slice(0, hash)}<i>{text.slice(hash)}</i></>}{'\n'}
            </span>
          )
        })}
      </code></pre>
    </section>
  )
}
