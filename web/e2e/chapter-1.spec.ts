import { expect, test } from '@playwright/test'

test('chapter 1 can be played from start to finish', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }
  await page.addInitScript(() => {
    localStorage.getItem('backpropolis.progress') ?? localStorage.setItem('backpropolis.progress', JSON.stringify({
      kind: 'backpropolis-progress', version: 1, completed: ['first-wire', 'press-play', 'step-and-rewind'],
    }))
  })
  const goals = page.getByRole('list', { name: 'Goals' })
  const done = page.getByRole('heading', { name: 'Quest complete' })
  const start = async (title: string) => {
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await page.getByRole('link', { name: 'Start' }).click()
    await expect(goals).toBeVisible()
    await expect(goals.getByText('(done)')).toHaveCount(0)
  }
  const back = () => page.getByRole('link', { name: 'Back to the questbook' }).click()
  await page.goto('/')

  await start('Weighted sum')
  await shot('c1-weighted-sum')
  await page.getByRole('slider', { name: 'weight 1' }).fill('2')
  await page.getByRole('slider', { name: 'weight 2' }).fill('-2')
  await expect(done).toHaveCount(0)
  await page.getByRole('slider', { name: 'bias' }).fill('0')
  await expect(done).toBeVisible()
  await shot('c2-weighted-sum-done')
  await back()

  await start('How wrong?')
  // Dragging past the bottom without stopping there doesn't count.
  for (const v of [-0.5, 0, 0.5, 1, 1.4, 3]) await page.getByRole('slider', { name: 'weight 1' }).fill(String(v))
  await expect(goals.getByText('(done)')).toHaveCount(0)
  await page.getByRole('slider', { name: 'weight 1' }).fill('1.9')
  await expect(goals.getByText('(done)')).toHaveCount(1)
  await shot('c3-how-wrong')
  await page.getByRole('slider', { name: 'weight 1' }).fill('5')
  await expect(done).toBeVisible()
  await shot('c4-how-wrong-done')
  await back()

  await start('Downhill')
  await page.getByRole('button', { name: 'weight 1 down' }).click()
  await expect(page.getByText('✕ Uphill.')).toBeVisible()
  const repeat = page.getByRole('button', { name: 'Repeat 10 times' })
  await expect(repeat).toBeDisabled()
  for (const move of ['weight 1 up', 'weight 2 down', 'bias down']) {
    await page.getByRole('button', { name: move }).click()
    await expect(page.getByText('✓ Downhill.')).toBeVisible()
  }
  await expect(goals.getByText('(done)')).toHaveCount(1)
  await shot('c5-downhill')
  await page.getByRole('button', { name: 'Move all three' }).click()
  await repeat.click()
  await expect(repeat).toBeEnabled()
  if (!(await done.isVisible())) await repeat.click()
  await expect(done).toBeVisible()
  await shot('c6-downhill-done')
  await back()

  await start('Too much energy')
  await page.getByRole('button', { name: 'Train', exact: true }).click()
  await page.waitForTimeout(1500)
  await expect(page.getByText('lower the learning rate')).toHaveCount(0)
  await shot('c7-too-much-energy')
  await expect(done).toHaveCount(0)
  await page.locator('.block', { hasText: 'Optimizer' }).click()
  await page.getByLabel('Learning rate').fill('0.1')
  await page.getByRole('slider', { name: 'Rewind to step' }).fill('0')
  const train = page.getByRole('button', { name: 'Train', exact: true })
  if (await train.isVisible()) await train.click()
  await expect(done).toBeVisible({ timeout: 15_000 })
  await shot('c8-too-much-energy-done')
  await back()
  await expect(page.getByText('7 of 15 main quests done')).toBeVisible()
  expect(errors).toEqual([])
})
