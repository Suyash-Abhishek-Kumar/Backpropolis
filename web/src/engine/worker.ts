// Runs training in the background, so the page stays responsive however big
// the network is. The page sends commands; this sends back short summaries.
import { fetchMnist, type Mnist } from './datasets'
import type { FromWorker, Speed, ToWorker } from './protocol'
import { finalTest, SPEEDS, Trainer } from './trainer'

let trainer: Trainer | null = null
let run = 0
let speed: Speed | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let lastView = 0
/** How long the last picture took, in milliseconds. */
let viewCost = 0
let mnist: Promise<Mnist> | null = null
let inspecting: string | null = null

const send = (message: FromWorker) => postMessage(message)

/**
 * Sends the state. A quick picture goes with every report, so it always matches the numbers beside it.
 * A slow one is refreshed at most 10 times a second while playing.
 */
function report(force = false) {
  if (!trainer) return
  const now = performance.now()
  const withView = force || !speed || viewCost < 4 || now - lastView > 100
  if (withView) lastView = now
  const status = trainer.status(speed !== null, withView)
  if (withView) viewCost = performance.now() - now
  send({ type: 'status', run, status })
}

function stop() {
  clearTimeout(timer)
  timer = undefined
  speed = null
}

function tick() {
  if (!trainer || !speed) return
  const { every, steps, budget } = SPEEDS[speed]
  const alive = trainer.run(steps, budget)
  if (!alive) stop()
  report(!alive)
  if (speed) timer = setTimeout(tick, every)
}

async function load(graph: ToWorker & { type: 'load' }) {
  stop()
  trainer = null
  run = graph.run
  const mine = run
  try {
    const needsMnist = graph.graph.blocks.some((b) => b.type === 'dataset' && b.settings.name === 'mnist')
    let digits: Mnist | undefined
    if (needsMnist) {
      send({ type: 'loading', run, message: 'Loading MNIST digits…' })
      mnist ??= fetchMnist(graph.mnistUrl).catch((e) => {
        mnist = null
        throw e
      })
      digits = await mnist
      if (mine !== run) return
      send({ type: 'loading', run, message: 'Preparing the digits…' })
    }
    trainer = new Trainer(graph.graph, digits)
    trainer.inspecting = inspecting
    send({ type: 'ready', run, info: trainer.info })
    report(true)
  } catch (e) {
    if (mine === run) send({ type: 'error', run, message: e instanceof Error ? e.message : String(e) })
  }
}

onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data
  if (message.type === 'inspect') inspecting = message.block
  if (message.type === 'load') {
    void load(message)
    return
  }
  if (!trainer) return
  try {
    switch (message.type) {
      case 'play':
        if (trainer.session.diverged) break
        clearTimeout(timer)
        speed = message.speed
        tick()
        return
      case 'pause':
        stop()
        break
      case 'step':
        stop()
        trainer.run(1, Infinity)
        break
      case 'goTo':
        stop()
        trainer.goTo(message.step)
        break
      case 'change':
        trainer.change(message.settings)
        break
      case 'test': {
        stop()
        const result = finalTest(trainer.session)
        if (result) send({ type: 'tested', run, result })
        break
      }
      case 'inspect':
        trainer.inspecting = message.block
        break
    }
    report(true)
  } catch (e) {
    send({ type: 'error', run, message: e instanceof Error ? e.message : String(e) })
  }
}
