import { expect, test } from '@playwright/test'

test('a small network can be built neuron by neuron', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  }
  await page.goto('/watch')
  const setup = page.getByRole('button', { name: 'Change the network' })
  await setup.click()
  const neurons = page.getByRole('button', { name: /^Neuron h/ })
  const layer = (n: number) => page.getByRole('group', { name: `Hidden layer ${n}` })
  const add = page.getByRole('button', { name: 'Add layer' })
  await expect(neurons).toHaveCount(3)
  await shot('b1-start')

  await layer(1).getByRole('button', { name: 'Remove a neuron' }).click()
  await add.click()
  await layer(2).getByRole('combobox').selectOption('relu')
  await expect(neurons).toHaveCount(5)
  await page.getByRole('button', { name: 'Next phase' }).click()
  await shot('b2-custom')
  await add.click()
  await expect(add).toBeDisabled()
  for (const n of [1, 2, 3]) {
    const more = layer(n).getByRole('button', { name: 'Add a neuron' })
    while (await more.isEnabled()) await more.click()
    await layer(n).getByRole('combobox').selectOption('sigmoid')
  }
  await expect(neurons).toHaveCount(24)
  await shot('b3-biggest')

  // It moves to another problem, and survives a reload.
  await page.getByRole('combobox', { name: 'Problem' }).selectOption('spirals')
  await expect(neurons).toHaveCount(24)
  await page.reload()
  await setup.click()
  await expect(page.getByRole('combobox', { name: 'Problem' })).toHaveValue('spirals')
  await expect(neurons).toHaveCount(24)

  // No hidden layers at all still works.
  for (let i = 0; i < 3; i++) await layer(1).getByRole('button', { name: 'Remove this layer' }).click()
  await expect(neurons).toHaveCount(0)
  await page.getByRole('button', { name: 'Next step' }).click()
  await shot('b4-none')
  await page.getByRole('button', { name: 'Use the suggested network' }).click()
  await expect(neurons).toHaveCount(16)
  expect(errors).toEqual([])
})
