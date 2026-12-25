// A neutral hover shows on whatever surface the item sits on, in light and dark: the background or the raised sidebar.
// Threshold 1.1:1 against the item at rest: light's neutral hover step (--ui-subtle on white) is 1.14:1, the step this
// library already treats as visible; dark must reach the same, on the raised surface too (it measured 1.00:1 there).
import { expect, test } from '@playwright/test'

const probes = [
  ['sidebar link (on raised)', '/view/dashboard', "[data-part='sidebar'] a:not([aria-current])"],
  ['menubar trigger', '/components/menubar', ".demo [data-part='menubar'] [data-part='trigger']"],
  ['nav-menu link', '/components/nav-menu', ".demo [data-part='nav-list'] :is([data-part='nav-trigger'], a)"],
  ['toolbar button', '/components/toolbar', ".demo [data-part='toolbar'] > :is(button:not([data-part]), a[href])"],
  ['editor tool', '/components/editor', ".demo [data-part='tool']:not([aria-pressed='true'])"],
] as const

const fill = (el: Element) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0]!, d[1]!, d[2]!, d[3]! / 255] }
  const under = (e: Element | null): number[] => {
    if (!e) return [255, 255, 255]
    const c = rgba(getComputedStyle(e).backgroundColor)
    if (c[3] === 1) return c.slice(0, 3)
    const u = under(e.parentElement)
    return c.slice(0, 3).map((v, i) => v * c[3]! + u[i]! * (1 - c[3]!))
  }
  const c = under(el)
  const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!)
}

for (const colorScheme of ['light', 'dark'] as const)
  for (const [name, route, sel] of probes)
    test(`${colorScheme}: ${name} hover is at least 1.1:1 against its rest fill`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      await page.goto(route)
      const item = page.locator(sel).first()
      const rest = await item.evaluate(fill)
      await item.hover()
      // Reduced motion keeps colour fades (#911·6), short: read once they're done
      await item.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const hover = await item.evaluate(fill)
      const ratio = (Math.max(rest, hover) + 0.05) / (Math.min(rest, hover) + 0.05)
      expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(1.1)
      await context.close()
    })

// #828-8: a state attribute weighs nothing and :hover weighs one pseudo-class, so the hover rules skip the pressed and
// current items: hovering one keeps its selection look (normal and forced colours).
const kept = [
  ['pressed toggle item', '/components/toggle', ".demo :is([data-part='toggle'], [data-part='toggle-item'])", 'aria-pressed'],
  ['pressed editor tool', '/components/editor', ".demo [data-part='tool']", 'aria-pressed'],
  ['current sidebar page', '/view/dashboard', "[data-part='sidebar'] a", 'aria-current'],
] as const

for (const forcedColors of ['none', 'active'] as const)
  for (const [name, route, sel, attr] of kept)
    test(`${forcedColors === 'active' ? 'forced colours: ' : ''}a ${name} keeps its look on hover`, async ({ browser }) => {
      const context = await browser.newContext({ forcedColors, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      await page.goto(route)
      const item = page.locator(sel).first()
      await item.waitFor()
      await item.evaluate((el, attr) => el.setAttribute(attr, attr === 'aria-current' ? 'page' : 'true'), attr)
      const look = (el: Element) => { const cs = getComputedStyle(el); return [cs.backgroundColor, cs.color] }
      await item.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))) // the pressed fade, done
      const rest = await item.evaluate(look)
      await item.hover()
      await item.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))) // colour fades stay (#911·6)
      expect(await item.evaluate(look)).toEqual(rest)
      await context.close()
    })
