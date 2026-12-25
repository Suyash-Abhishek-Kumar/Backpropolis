import { expect, test as base, type Page } from '@playwright/test'

/** The main quests in order. */
const BEFORE = [
  'first-wire', 'press-play', 'step-and-rewind', 'weighted-sum', 'how-wrong', 'downhill', 'too-much-energy',
  'straight-line', 'follow-the-blame', 'silent-layers', 'spiral', 'hold-some-back', 'memorizer', 'many-answers',
]

/** Starts one quest with everything before it done, so the quests can be tested side by side. */
export const test = base.extend<{ quest: (title: string, done: number, side?: string) => Promise<void>; shot: (name: string) => Promise<void> }>({
  shot: async ({ page }, use) => use(async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }),
  quest: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await use(async (title, done, side) => {
      await page.addInitScript((completed) => {
        localStorage.getItem('backpropolis.progress') ?? localStorage.setItem('backpropolis.progress',
          JSON.stringify({ kind: 'backpropolis-progress', version: 1, completed }))
      }, BEFORE.slice(0, done))
      await page.goto('/questbook')
      // A side quest is never the suggested one, so pick it on the map.
      if (side) await page.getByRole('button', { name: `${title}. ${side}, side quest` }).click()
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await page.getByRole('link', { name: 'Start' }).click()
      await expect(page.getByRole('list', { name: 'Goals' })).toBeVisible()
      await expect(page.getByText('(done)')).toHaveCount(0)
    })
    expect(errors).toEqual([])
  },
})
export const parts = (page: Page) => ({
  goals: page.getByRole('list', { name: 'Goals' }),
  done: page.getByRole('heading', { name: 'Quest complete' }),
  train: page.getByRole('button', { name: 'Train', exact: true }),
  add: (name: string) => page.getByRole('navigation', { name: 'Blocks' }).getByRole('button', { name }).click(),
})

/** Drags a wire between two pins. Blocks are named by their id. */
export async function wire(page: Page, from: string, to: string) {
  const pin = (at: string, side: string) => {
    const [block, name] = at.split('.')
    return page.locator(`.react-flow__node[data-id="${block}"] .react-flow__handle.${side}[data-handleid="${name}"]`)
  }
  await pin(from, 'source').dragTo(pin(to, 'target'))
}
