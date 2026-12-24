import { expect, type Page } from '@playwright/test'
import { parts, test } from './quest'

/** Drags a wire between two pins. Blocks are named by their id. */
async function wire(page: Page, from: string, to: string) {
  const pin = (at: string, side: string) => {
    const [block, name] = at.split('.')
    return page.locator(`.react-flow__node[data-id="${block}"] .react-flow__handle.${side}[data-handleid="${name}"]`)
  }
  await pin(from, 'source').dragTo(pin(to, 'target'))
}

test('The straight line', async ({ page, quest, shot }) => {
  const { done, train, add } = parts(page)
  await quest('The straight line', 7)
  await train.click()
  await page.waitForTimeout(1500)
  await expect(done).toHaveCount(0)
  await shot('d1-straight-line')
  await add('Activation')
  await wire(page, 'dense-1.y', 'activation-1.x')
  await wire(page, 'activation-1.y', 'dense-2.x')
  await train.click()
  await expect(done).toBeVisible({ timeout: 20_000 })
  await shot('d2-straight-line-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('8 of 15 main quests done')).toBeVisible()
})

test('Follow the blame', async ({ page, quest, shot }) => {
  const { goals, done } = parts(page)
  await quest('Follow the blame', 8)
  await shot('d3-blame')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Input x1')
  await expect(page.getByText('Not that one.')).toBeVisible()
  await click('How far off the guess is')
  await click('Weight from h1 to the guess')
  await shot('d4-blame-halfway')
  await click('Slope of h1')
  await click('Input x1')
  await expect(goals.getByText('(done)')).toHaveCount(1)
  await click('Turn it up by 0.1')
  await expect(page.getByText('✕ The loss rose.')).toBeVisible()
  await expect(done).toHaveCount(0)
  await click('Turn it down by 0.1')
  await expect(done).toBeVisible()
  await shot('d5-blame-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('9 of 15 main quests done')).toBeVisible()
})

test('The silent layers', async ({ page, quest, shot }) => {
  const { done, train } = parts(page)
  await quest('The silent layers', 9)
  await train.click()
  await page.waitForTimeout(1500)
  await shot('d6-silent')
  await expect(done).toHaveCount(0)
  for (const n of [2, 4, 6, 8]) {
    await page.locator(`.react-flow__node[data-id="activation-${n}"] .block-head`).click()
    await page.getByLabel('Function').selectOption('relu')
  }
  await expect(train).toBeEnabled()
  await train.click()
  await expect(done).toBeVisible({ timeout: 30_000 })
  await shot('d7-silent-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('10 of 15 main quests done')).toBeVisible()
})

test('The spiral', async ({ page, quest, shot }) => {
  const { done, train, add } = parts(page)
  await quest('The spiral', 10)
  await shot('d8-spiral')
  const order = ['Dense', 'Activation', 'Dense', 'Activation', 'Dense', 'Loss', 'Optimizer']
  for (const name of order) await add(name)
  for (const [id, units] of [['dense-1', '16'], ['dense-2', '16'], ['dense-3', '1']]) {
    await page.locator(`.react-flow__node[data-id="${id}"] .block-head`).click()
    await page.getByLabel('Units').fill(units)
  }
  await wire(page, 'data.x', 'dense-1.x')
  await wire(page, 'dense-1.y', 'activation-1.x')
  await wire(page, 'activation-1.y', 'dense-2.x')
  await wire(page, 'dense-2.y', 'activation-2.x')
  await wire(page, 'activation-2.y', 'dense-3.x')
  await wire(page, 'dense-3.y', 'loss-1.prediction')
  await wire(page, 'data.target', 'loss-1.target')
  await wire(page, 'loss-1.loss', 'optimizer-1.loss')
  await shot('d9-spiral-built')
  await train.click()
  await expect(done).toBeVisible({ timeout: 40_000 })
  await shot('d10-spiral-done')
  await page.getByRole('link', { name: 'Back to the questbook' }).click()
  await expect(page.getByText('11 of 15 main quests done')).toBeVisible()
})
