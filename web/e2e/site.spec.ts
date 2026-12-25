import { expect, test } from '@playwright/test'

const PAGES = [
  ['/', 'See how a neural network learns'], ['/questbook', 'Questbook'], ['/questbook/first-wire', 'First wire'],
  ['/progress', 'Your progress'], ['/sandbox', 'Sandbox'], ['/watch', 'Watch it learn'], ['/about', 'How it works'],
  ['/nowhere', 'There is no page here'],
]

test('every page opens by its address and fits narrow screens', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  for (const [path, heading] of PAGES) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(page).toHaveTitle(/Backpropolis/)
    const name = path.slice(1).replace('/', '-') || 'home'
    if (process.env.SHOTS) {
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${process.env.SHOTS}/s-${name}.png`, fullPage: true })
    }
    await page.setViewportSize({ width: 400, height: 800 })
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/m-${name}.png` })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(400)
  }
  expect(errors).toEqual([])
})

test('links, the back button and titles work without reloading', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => { (window as { stayed?: boolean }).stayed = true })
  const menu = page.getByRole('navigation', { name: 'Site' })
  await menu.getByRole('link', { name: 'Questbook' }).click()
  await expect(page).toHaveURL(/\/questbook$/)
  await expect(page).toHaveTitle('Questbook · Backpropolis')
  await page.getByRole('link', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/questbook\/first-wire$/)
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Questbook' })).toBeVisible()
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true)
})

test('the network on the home page learns', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.demo-numbers')).toHaveText(/Step [4-9]\d{2}/, { timeout: 15_000 })
  // The picture fills its frame, rather than a corner of it.
  const [canvas, frame] = await Promise.all(['.demo canvas', '.demo .plane'].map((s) => page.locator(s).boundingBox()))
  expect(canvas!.width).toBeCloseTo(frame!.width, 0)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('button', { name: 'Train' })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/s-home-trained.png` })
})

test('building, training and code are pages of one network', async ({ page }) => {
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }
  await page.goto('/sandbox')
  await page.getByRole('button', { name: /^Three blobs/ }).click()
  await expect(page).toHaveURL(/\/sandbox\/build$/)
  await expect(page.getByRole('button', { name: 'Train', exact: true })).toHaveCount(0)
  await expect(page.locator('.block')).toHaveCount(6)
  await page.waitForTimeout(200)
  await shot('s-build')
  const tabs = page.getByRole('navigation', { name: 'Your network' })
  await tabs.getByRole('link', { name: 'Train' }).click()
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect(page.getByText(/^Step \d{2,}$/)).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).click()
  await shot('s-train')
  // A clicked block takes the place of the results, until asked back.
  await page.locator('.react-flow__node[data-id="dense-1"] .block-head').click()
  await expect(page.getByRole('region', { name: 'Results' })).toHaveCount(0)
  await shot('s-train-block')
  await page.getByRole('button', { name: 'Back to the results' }).click()
  await expect(page.getByRole('region', { name: 'Results' })).toBeVisible()
  // Going to another view and back keeps the training.
  await tabs.getByRole('link', { name: 'Code' }).click()
  await shot('s-code')
  await tabs.getByRole('link', { name: 'Train' }).click()
  await expect(page.getByText(/^Step \d{2,}$/)).toBeVisible()
  // The previous network can be brought back.
  await page.getByRole('link', { name: 'Networks' }).click()
  await expect(page.getByText('Three blobs, 6 blocks')).toBeVisible()
})

test('finished quests are explained on the progress page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('backpropolis.progress',
    JSON.stringify({ kind: 'backpropolis-progress', version: 1, completed: ['first-wire', 'press-play'] })))
  await page.goto('/progress')
  await expect(page.getByText('2 of 15 main quests done')).toBeVisible()
  await page.getByText('Press play').click()
  await expect(page.getByRole('link', { name: 'Play again' })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/s-progress-open.png` })
})
