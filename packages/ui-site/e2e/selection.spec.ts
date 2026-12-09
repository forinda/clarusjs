// A selected item (the current page, a pressed filter or range) stands apart from its unselected neighbours in light
// and dark, on the background and on the raised sidebar: by its fill (1.3:1 or more), or by an accent bar that meets
// 3:1 against that fill (not by colour alone, docs/ui-principles.md).
import { expect, test, type Page } from '@playwright/test'

const cases = [
  { name: 'sidebar current page (on raised)', route: '/view/dashboard', on: "[data-part='sidebar'] a[aria-current='page']", off: "[data-part='sidebar'] a:not([aria-current])" },
  { name: 'dashboard status filter', route: '/view/dashboard', on: ".dash-table-status button[aria-pressed='true']", off: ".dash-table-status button[aria-pressed='false']" },
  { name: 'chart range', route: '/components/chart-interactive', on: ".demo [data-part='chart-ranges'] button[aria-pressed='true']", off: ".demo [data-part='chart-ranges'] button[aria-pressed='false']" },
  { name: 'calendar view switch', route: '/view/calendar-app', on: ".cal-views button[aria-pressed='true']", off: ".cal-views button[aria-pressed='false']" },
  { name: 'data table team filter', route: '/components/data-table', on: ".people-teams button[aria-pressed='true']", off: ".people-teams button[aria-pressed='false']", click: '.people-teams button' },
]

/** The fill of each element (its background over what's behind it), and the colour of an inset box-shadow, if any. */
function measure(page: Page, on: string, off: string) {
  return page.evaluate(([on, off]) => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0]!, d[1]!, d[2]!, d[3]! / 255] }
    const fill = (el: Element | null): number[] => {
      if (!el) return [255, 255, 255, 1]
      const c = rgba(getComputedStyle(el).backgroundColor)
      if (c[3] === 1) return c
      const under = fill(el.parentElement)
      return c.slice(0, 3).map((v, i) => v * c[3]! + under[i]! * (1 - c[3]!)).concat(1)
    }
    const lum = (c: number[]) => { const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!) }
    const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    const a = document.querySelector(on)!, b = document.querySelector(off)!
    const shadow = getComputedStyle(a).boxShadow
    const bar = /inset/.test(shadow) ? ratio(rgba(shadow.match(/rgba?\([^)]*\)|#\w+/)![0]), fill(a)) : 0
    return { fill: ratio(fill(a), fill(b)), bar }
  }, [on, off] as const)
}

for (const colorScheme of ['light', 'dark'] as const)
  for (const c of cases)
    test(`${colorScheme}: ${c.name} stands apart from its neighbours (fill 1.3:1, or a 3:1 accent bar)`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      await page.goto(c.route)
      if (c.click) {
        await page.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
        await page.locator(c.click).first().click()
      }
      await page.locator(c.on).first().waitFor()
      const { fill, bar } = await measure(page, c.on, c.off)
      expect(fill >= 1.3 || bar >= 3, `fill ${fill.toFixed(2)}:1, bar ${bar.toFixed(2)}:1`).toBe(true)
      await context.close()
    })
