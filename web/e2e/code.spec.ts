import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('a network can be read, copied and downloaded as PyTorch', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }
  await page.goto('/#sandbox')
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('moons')
  await page.locator('.react-flow__node[data-id="optimizer"]').click()
  const view = page.locator('.react-flow__viewport')
  const before = await view.getAttribute('style')
  await page.getByRole('button', { name: 'Code', exact: true }).click()
  const code = page.getByRole('region', { name: 'PyTorch code' })
  const marked = code.locator('.line.on')
  await expect(marked).toHaveText(/torch\.optim\.Adam/)
  await expect(marked).toBeInViewport()
  await shot('code-1')

  // A line leads to its block, and a changed setting changes the code.
  await code.getByText('nn.Linear(').first().click()
  await expect(marked).toHaveCount(3)
  const units = page.getByLabel('Units', { exact: true })
  await units.fill('13')
  await units.press('Enter')
  await expect(marked.first()).toHaveText(/nn\.Linear\(2, 13\)/)
  await shot('code-2')

  await code.getByRole('button', { name: 'Copy' }).click()
  await expect(code.getByRole('button', { name: 'Copied' })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  const [download] = await Promise.all([page.waitForEvent('download'), code.getByRole('button', { name: 'Download' }).click()])
  expect(download.suggestedFilename()).toBe('network.py')
  expect(readFileSync(await download.path(), 'utf8')).toBe(copied)
  expect(copied).toContain('nn.Linear(13, ')

  // An unfinished network says what is missing, and the graph comes back as it was.
  await expect(page.locator('.react-flow__node').first()).toBeHidden()
  await page.getByRole('button', { name: 'Graph', exact: true }).click()
  expect(await view.getAttribute('style')).toBe(before)
  await page.locator('.react-flow__node[data-id="optimizer"]').click()
  await page.keyboard.press('Delete')
  await page.getByRole('button', { name: 'Code', exact: true }).click()
  await expect(code).toContainText('once the network is complete')
  await shot('code-3')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(code).toContainText('torch.optim.Adam')
  await page.getByRole('button', { name: 'Graph', exact: true }).click()
  await expect(page.locator('.react-flow__node').first()).toBeInViewport()
  await shot('code-4')
  expect(errors).toEqual([])
})
