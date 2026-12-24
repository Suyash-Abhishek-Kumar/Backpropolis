import { expect } from '@playwright/test'
import { parts, test } from './quest'

test('Weighted sum', async ({ page, quest, shot }) => {
  const { done } = parts(page)
  await quest('Weighted sum', 3)
  await shot('c1-weighted-sum')
  await page.getByRole('slider', { name: 'weight 1' }).fill('2')
  await page.getByRole('slider', { name: 'weight 2' }).fill('-2')
  await expect(done).toHaveCount(0)
  await page.getByRole('slider', { name: 'bias' }).fill('0')
  await expect(done).toBeVisible()
  await shot('c2-weighted-sum-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('4 of 15 main quests done')).toBeVisible()
})

test('How wrong?', async ({ page, quest, shot }) => {
  const { goals, done } = parts(page)
  await quest('How wrong?', 4)
  // Dragging past the bottom without stopping there doesn't count.
  for (const v of [-0.5, 0, 0.5, 1, 1.4, 3]) await page.getByRole('slider', { name: 'weight 1' }).fill(String(v))
  await expect(goals.getByText('(done)')).toHaveCount(0)
  await page.getByRole('slider', { name: 'weight 1' }).fill('1.9')
  await expect(goals.getByText('(done)')).toHaveCount(1)
  await shot('c3-how-wrong')
  await page.getByRole('slider', { name: 'weight 1' }).fill('5')
  await expect(done).toBeVisible()
  await shot('c4-how-wrong-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('5 of 15 main quests done')).toBeVisible()
})

test('Downhill', async ({ page, quest, shot }) => {
  const { goals, done } = parts(page)
  await quest('Downhill', 5)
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
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('6 of 15 main quests done')).toBeVisible()
})

test('Too much energy', async ({ page, quest, shot }) => {
  const { done, train } = parts(page)
  await quest('Too much energy', 6)
  await train.click()
  await page.waitForTimeout(1500)
  await expect(page.getByText('lower the learning rate')).toHaveCount(0)
  await shot('c7-too-much-energy')
  await expect(done).toHaveCount(0)
  await page.locator('.block', { hasText: 'Optimizer' }).click()
  await page.getByLabel('Learning rate').fill('0.1')
  await page.getByRole('slider', { name: 'Rewind to step' }).fill('0')
  // Rewinding pauses training, but not in the same instant.
  await train.click()
  await expect(done).toBeVisible({ timeout: 15_000 })
  await shot('c8-too-much-energy-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('7 of 15 main quests done')).toBeVisible()
})
