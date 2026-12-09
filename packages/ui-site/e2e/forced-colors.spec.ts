// Forced colours (Windows High Contrast) drop backgrounds and box-shadows: a switch keeps a CanvasText border and a
// Highlight track and thumb when on, and the sidebar's current page an underline.
import { expect, test } from '@playwright/test'

test.use({ contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' } }) // no transition: read the end state

test('forced colours: a switch shows its track, and on, a Highlight track with a contrasting thumb', async ({ page }) => {
  await page.goto('/components/switch')
  const look = (checked: boolean) => page.locator(`.demo [data-part='switch'] input${checked ? ':checked' : ':not(:checked)'}`).first().evaluate((el) => {
    const cs = getComputedStyle(el), thumb = getComputedStyle(el, '::after'), canvas = getComputedStyle(document.body).backgroundColor
    return { border: parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor !== canvas, track: cs.backgroundColor, thumb: thumb.backgroundColor, canvas }
  })
  const off = await look(false)
  expect(off.border, 'track border').toBe(true)
  expect(off.thumb, 'thumb off').not.toBe(off.track)
  await page.locator(".demo [data-part='switch'] input").first().check()
  const on = await look(true)
  expect(on.track, 'track on').not.toBe(on.canvas)
  expect(on.thumb, 'thumb on').not.toBe(on.track)
})

test('forced colours: the sidebar\'s current page is underlined', async ({ page }) => {
  await page.goto('/view/dashboard')
  const current = page.locator("[data-part='sidebar'] a[aria-current='page']").first()
  expect(await current.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('underline')
})
