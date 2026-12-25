import { expect, test } from '@playwright/test'

test('chapter 0 can be played from start to finish', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }
  const goals = page.getByRole('list', { name: 'Goals' })
  const done = page.getByRole('heading', { name: 'Quest complete' })

  await page.goto('/questbook')
  await expect(page.getByRole('button', { name: /^Weighted sum.*Locked/ })).toBeVisible()
  await shot('1-questbook')
  await page.goto('/questbook/press-play')
  await expect(page.getByText(`can't be opened yet`)).toBeVisible()
  await page.goto('/questbook')
  await page.getByRole('link', { name: 'Start' }).click()

  // 1. First wire
  await expect(goals.getByText('(done)')).toHaveCount(0)
  await shot('2-first-wire')
  await page.getByRole('button', { name: 'Show a hint' }).click()
  await page.getByRole('navigation', { name: 'Blocks' }).getByRole('button', { name: 'Probe' }).click()
  await expect(goals.getByText('(done)')).toHaveCount(1)
  const from = page.locator('.react-flow__handle.source[data-handleid="x"]')
  const to = page.locator('.react-flow__handle.target[data-handleid="x"]')
  await from.dragTo(to)
  await expect(done).toBeVisible()
  await expect(page.getByRole('img', { name: 'The examples on this wire' })).toBeVisible()
  await shot('3-first-wire-done')

  // 2. Press play
  // Finishing leads to the questbook, with the next quest picked.
  const onwards = async (title: string) => {
    await page.getByRole('link', { name: 'Back to the questbook' }).click()
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await page.getByRole('link', { name: 'Start' }).click()
  }
  await onwards('Press play')
  await expect(goals.getByText('(done)')).toHaveCount(0)
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await expect(done).toBeVisible({ timeout: 60_000 })
  await shot('4-press-play-done')

  // 3. Step and rewind
  await onwards('Step and rewind')
  await expect(page.getByRole('region', { name: 'Build the network' })).toHaveCount(0)
  const next = page.getByRole('button', { name: 'Next phase' })
  for (let i = 0; i < 4; i++) await next.click()
  await expect(goals.getByText('(done)')).toHaveCount(1)
  // The numbers about the selected wire stay inside their panel.
  const panel = (await page.locator('aside').boundingBox())!
  for (const fact of await page.locator('aside dd').all()) expect((await fact.boundingBox())!.x).toBeGreaterThan(panel.x)
  await shot('5-step-and-rewind')
  await page.getByRole('button', { name: 'Back', exact: false }).first().click()
  await expect(done).toBeVisible()
  await shot('6-step-and-rewind-done')

  // Chapter 1 is next, and progress survives a reload.
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await page.reload()
  await expect(page.getByText('3 of 15 main quests done')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Weighted sum.*Ready to play/ })).toBeVisible()
  await page.getByRole('button', { name: /^Read the digits/ }).hover()
  await shot('7-questbook-after')
  expect(errors).toEqual([])
})

test('a quest leaves the sandbox alone until asked', async ({ page }) => {
  await page.goto('/sandbox/build')
  await expect(page.locator('.block')).toHaveCount(6)
  const canvas = (await page.locator('.canvas').boundingBox())!
  await expect.poll(async () => (await page.locator('.block').first().boundingBox())!.x - canvas.x).toBeGreaterThan(20)
  await page.goto('/questbook/first-wire')
  await expect(page.locator('.block')).toHaveCount(1)
  await page.goto('/sandbox/build')
  await expect(page.locator('.block')).toHaveCount(6)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/8-sandbox.png` })
})
