// R10: at Compact density (--ui-space: 3px) checkboxes, radios and switches keep a usable size: 18px boxes, a 36x20
// switch, their sizes at the default 4px.
import { expect, test } from '@playwright/test'

for (const [route, sel, min] of [
  ['/components/checkbox', "[data-part='checkbox'] input", [18, 18]],
  ['/components/radio-group', "[data-part='radio'] input", [18, 18]],
  ['/components/switch', "[data-part='switch'] input", [36, 20]],
] as const)
  test(`compact density: ${route.slice(12)} stays at least ${min.join('x')}px`, async ({ page }) => {
    await page.goto(route)
    await page.addStyleTag({ content: ':root, :root[data-theme], [data-theme], .demo { --ui-space: 3px !important; }' })
    const [w, h] = await page.locator('.demo').first().evaluate((el, sel) => { const r = el.querySelector(sel)!.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }, sel)
    expect(w).toBeGreaterThanOrEqual(min[0])
    expect(h).toBeGreaterThanOrEqual(min[1])
  })
