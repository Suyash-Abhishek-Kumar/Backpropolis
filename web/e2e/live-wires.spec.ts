import { expect, test, type Page } from '@playwright/test'

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
}
const open = async (page: Page, name: RegExp) => {
  await page.goto('/sandbox')
  await page.getByRole('button', { name }).click()
}
const show = (page: Page, view: string) => page.getByRole('link', { name: view, exact: true }).click()
const label = (page: Page, text: string | RegExp) => page.locator('.wire-label').filter({ hasText: text })
/** How many dots can be seen right now. */
const moving = (page: Page, kind: string) => page.locator(kind).evaluateAll((dots) => dots.filter((d) => getComputedStyle(d).opacity !== '0').length)

test('wires show their values, and dots run along them while training', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, /^Moons/)
  await expect(page.locator('.wire-values')).toHaveCount(0) // only sizes while building

  await show(page, 'Train')
  await expect(label(page, /^loss \d/)).toBeVisible()
  await expect(label(page, /^answer [01]$/)).toBeVisible()
  await expect(label(page, '8 values').first().locator('rect')).toHaveCount(8)
  await expect(label(page, /^1 value[+−]\d/)).toBeVisible()
  expect(await page.locator('.wire-pulse').count()).toBe(0)
  await shot(page, 'live-1-ready')

  // One step: values go right, then gradients come back, then it is quiet.
  const loss = await label(page, /^loss/).innerText()
  await page.getByRole('button', { name: 'Step ▶' }).click()
  await expect.poll(() => moving(page, '.wire-pulse:not(.back)')).toBeGreaterThan(0)
  expect(await moving(page, '.wire-pulse.back')).toBe(0)
  await shot(page, 'live-2-forward')
  await expect.poll(() => moving(page, '.wire-pulse.back')).toBeGreaterThan(0)
  expect(await moving(page, '.wire-pulse:not(.back)')).toBe(0)
  await shot(page, 'live-3-back')
  await expect.poll(() => moving(page, '.wire-pulse')).toBe(0)
  await expect(label(page, /^loss/)).not.toHaveText(loss)

  // Playing keeps them going, and pausing stops them.
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect(page.getByText(/^Step \d{3}/)).toBeVisible()
  await expect.poll(() => moving(page, '.wire-pulse')).toBeGreaterThan(0)
  await shot(page, 'live-4-playing')
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.locator('.wire-pulse')).toHaveCount(0)

  // A click on a wire lists its numbers.
  await page.locator('.react-flow__edge').filter({ has: page.locator('path') }).nth(1).locator('.react-flow__edge-interaction').click({ force: true })
  const numbers = page.getByRole('region', { name: 'On this wire' })
  await expect(numbers.getByRole('row')).toHaveCount(9)
  await expect(numbers.getByRole('columnheader', { name: '← Gradient' })).toBeVisible()
  await shot(page, 'live-5-details')
  expect(errors).toEqual([])
})

test('a wire says when no gradient comes back', async ({ page }) => {
  await open(page, /^XOR by hand/)
  await show(page, 'Train')
  await expect(label(page, /^loss/)).toBeVisible()
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect.poll(() => moving(page, '.wire-pulse')).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('button', { name: 'Train', exact: true })).toBeVisible()
  await page.locator('.react-flow__edge[data-id="dense-1.y>activation-2.x"] .react-flow__edge-interaction').click({ force: true })
  await expect(page.getByText('no gradient comes back along this wire')).toBeVisible()
  await shot(page, 'live-6-no-gradient')
})

test('digits fit on a wire too', async ({ page }) => {
  await open(page, /^Handwritten digits/)
  await show(page, 'Train')
  await expect(label(page, '784 values').locator('rect')).toHaveCount(12, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect.poll(() => moving(page, '.wire-pulse')).toBeGreaterThan(0)
  await page.locator('.react-flow__edge[data-id="data.x>dense-1.x"] .react-flow__edge-interaction').click({ force: true })
  await expect(page.getByRole('region', { name: 'On this wire' })).toContainText('the data has nothing to learn')
  await page.locator('.react-flow__edge[data-id="dense-1.y>activation-2.x"] .react-flow__edge-interaction').click({ force: true })
  await expect(page.getByRole('region', { name: 'On this wire' })).toContainText('largest of up to 2 neighbours')
  await shot(page, 'live-7-digits')
})

test('nothing moves for people who turned animations off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, /^Moons/)
  await show(page, 'Train')
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect(page.getByText(/^Step \d{2}/)).toBeVisible()
  await expect(label(page, /^loss \d/)).toBeVisible()
  expect(await page.evaluate(() => document.querySelector('.canvas')!.getAnimations({ subtree: true }).filter((a) => (a.effect as KeyframeEffect).target?.classList.contains('wire-pulse')).length)).toBe(0)
})
