// Range slider (#1216): ui-primitives' slider, native range inputs; one thumb, or two kept apart for a range.
import { expect, test } from '@playwright/test'
import { axeViolations, modes, pageIn } from './helpers.ts'

async function open(page: import('@playwright/test').Page) {
  await page.goto('/components/range-slider')
  await page.locator('.demo cl-island[c="slider"][data-cl-ready]').nth(1).waitFor({ state: 'attached' })
  const demo = page.locator('.demo:not(.example)')
  const price = demo.locator('[data-part="slider-root"]').nth(1)
  return { demo, volume: demo.getByRole('slider', { name: 'Volume' }), price, low: price.getByRole('slider', { name: 'Minimum' }), high: price.getByRole('slider', { name: 'Maximum' }) }
}

test('one thumb: the keys are the browser\'s, the readout and the bound value follow', async ({ page }) => {
  const { demo, volume } = await open(page)
  await volume.focus()
  await page.keyboard.press('ArrowRight')
  await expect(volume).toHaveValue('41')
  await page.keyboard.press('End')
  await expect(demo.locator('[data-part="slider-value"]').first()).toHaveText('100')
  await expect(demo.locator('.out').first()).toHaveText('100')
})

test('a range: the thumbs stay a gap apart and never cross; values formatted for screen readers', async ({ page }) => {
  const { demo, price, low, high } = await open(page)
  await expect(low).toHaveAttribute('aria-valuetext', '€120')
  await low.focus()
  await page.keyboard.press('End') // up to the high thumb, less the gap
  await expect(low).toHaveValue('330')
  await high.focus()
  await page.keyboard.press('Home')
  await expect(high).toHaveValue('380')
  await expect(price.locator('[data-part="slider-value"]')).toHaveText('€330 – €380')
  await expect(demo.locator('.out').nth(1)).toHaveText('330–380')
})

test('a range: a press on the track moves the nearer thumb there; the fill runs between the thumbs', async ({ page }) => {
  const { price, low, high } = await open(page)
  const track = price.locator('[data-part="slider-track"]')
  const box = (await track.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height / 2) // 50: nearer the low thumb
  await expect(low).toHaveValue('50')
  await expect(low).toBeFocused()
  await expect(high).toHaveValue('380')
  const fill = (await price.locator('[data-part="slider-range"]').boundingBox())!
  expect(Math.abs(fill.x - (box.x + box.width * 0.1))).toBeLessThan(2)
  expect(Math.abs(fill.x + fill.width - (box.x + box.width * 0.76))).toBeLessThan(2)
  // Dragging a thumb is the browser's: the high thumb, from 380 to about 450
  const thumbX = box.x + box.width * 0.76
  await page.mouse.move(thumbX, box.y + box.height / 2)
  await page.mouse.down()
  await expect(price).toHaveAttribute('data-dragging', '')
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(high).toHaveValue('450')
  await expect(price).not.toHaveAttribute('data-dragging')
})

test('the form gets each value under its name', async ({ page }) => {
  const { demo } = await open(page)
  const sent = await demo.evaluate((form) => [...new FormData(form as HTMLFormElement).entries()].map(([k, v]) => `${k}=${v}`))
  expect(sent).toEqual(['volume=40', 'price=120', 'price=380'])
})

for (const mode of modes) {
  test(`/components/range-slider passes axe (${mode.label})`, async ({ browser }) => {
    const page = await pageIn(browser, mode)
    await open(page)
    expect(await axeViolations(page)).toEqual([])
  })
}
