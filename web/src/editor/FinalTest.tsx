import { useEffect, useRef } from 'react'
import type { TestResult } from '../engine/protocol'
import type { Training } from './useTraining'

/** One look at the examples that were set aside from the start. */
export function FinalTest({ training }: { training: Training }) {
  const { status, tested } = training
  const ready = training.phase === 'ready' && !training.stale && !!status && status.step > 0 && !status.diverged
  // The button is often reached by scrolling down, and the result appears at the top.
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (tested) ref.current!.parentElement!.scrollTop = 0
  }, [tested])
  return (
    <section ref={ref} className="panel final-test" aria-label="Final test">
      <h2>Final test</h2>
      {!tested && <p className="dim small">1,000 digits, kept aside since the start. Take it once you are happy with the unseen result.</p>}
      <button disabled={!ready} onClick={training.test}>{tested ? 'Take it again' : 'Take the final test'}</button>
      <div role="status">
        {tested && !training.stale && <>
          <p><b>{(tested.accuracy * 100).toFixed(1)}%</b> right <span className="dim">at step {tested.step}</span></p>
          {tested.mistakes.length > 0 && <>
            <p className="dim small">Some it misread, with the right answer → its guess:</p>
            <ul className="mistakes">{tested.mistakes.map((m, i) => <Digit key={`${tested.step} ${i}`} {...m} />)}</ul>
          </>}
        </>}
      </div>
    </section>
  )
}

function Digit({ pixels, guess, answer }: TestResult['mistakes'][number]) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    const image = ctx.createImageData(28, 28)
    pixels.forEach((v, i) => image.data.set([v * 255, v * 255, v * 255, 255], i * 4))
    ctx.putImageData(image, 0, 0)
  }, [pixels])
  return (
    <li>
      <canvas ref={ref} width={28} height={28} role="img" aria-label={`A handwritten ${answer}`} />
      <span className="small">{answer} → {guess}</span>
    </li>
  )
}
