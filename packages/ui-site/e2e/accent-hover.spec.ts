// The accent button's hover moves away from the background: darker in light, lighter in dark, so its text gains
// contrast instead of losing it (dark: 6.9:1 at rest, 8.6:1 hovered).
import { expect, test } from '@playwright/test'

for (const colorScheme of ['light', 'dark'] as const)
  test(`${colorScheme}: the default button's hover keeps its text at least as readable as at rest`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto('/components/button')
    const button = page.locator(".demo [data-part='button'][data-variant='default']").first()
    const contrast = () => button.evaluate((el) => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const rgb = (c: string) => { cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3) }
      const lum = (c: number[]) => { const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!) }
      const cs = getComputedStyle(el), [a, b] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))]
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    })
    const rest = await contrast()
    await button.hover()
    await page.waitForTimeout(300)
    const hovered = await contrast()
    expect(hovered, `rest ${rest.toFixed(2)}:1, hovered ${hovered.toFixed(2)}:1`).toBeGreaterThanOrEqual(rest)
    await context.close()
  })
