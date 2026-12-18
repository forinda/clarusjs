// #1352: this site uses the Bridge look (@clarusjs/theme-docs/looks/bridge.css) with its own type: JetBrains Mono for
// headings and code, IBM Plex Sans for text, both self-hosted.
import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1400, height: 900 } })

test('Bridge: the look applies, over the theme, with the site\'s fonts loaded from the site itself', async ({ page }) => {
  const fonts: string[] = []
  page.on('request', (r) => {
    if (r.resourceType() === 'font') fonts.push(r.url())
  })
  await page.goto('/guide/getting-started')
  await page.evaluate(() => document.fonts.ready)
  const look = await page.evaluate(() => {
    const css = (sel: string, pseudo?: string) => getComputedStyle(document.querySelector(sel)!, pseudo)
    return {
      h1: css('h1').fontFamily,
      body: css('body').fontFamily,
      code: css('pre code').fontFamily,
      // code reads as typed: no ligature turns => into an arrow
      ligatures: css('pre code').fontVariantLigatures,
      mono: document.fonts.check('16px "JetBrains Mono Variable"'),
      sans: document.fonts.check('16px "IBM Plex Sans Variable"'),
      cut: css('.code-block').clipPath,
      marker: css('.td-content h2', '::before').content,
      rail: css('.td-toc ul').borderLeftWidth,
      // the look's tokens beat @clarusjs/ui's (ui.css sets them outside layers too; the look loads after it)
      radius: css('.code-block pre').borderBottomLeftRadius,
    }
  })
  expect(look.h1).toMatch(/^"JetBrains Mono Variable"/)
  expect(look.body).toMatch(/^"IBM Plex Sans Variable"/)
  expect(look.code).toMatch(/^"JetBrains Mono Variable"/)
  expect(look.mono && look.sans).toBe(true)
  expect(look.cut).toMatch(/^polygon/) // the look's rule won over the theme's
  expect(look.marker).toBe('""')
  expect(look.rail).toBe('1px')
  expect(look.radius).toBe('0px')
  expect(look.ligatures).toBe('none')
  expect(fonts.length).toBeGreaterThan(0)
  for (const url of fonts) expect(new URL(url).origin).toBe(new URL(page.url()).origin)
})

test('Bridge: the corner cut never covers Copy, and a clipped link keeps a visible focus ring', async ({ page }) => {
  await page.goto('/guide/getting-started')
  const copy = page.locator('.code-block .td-copy').first()
  await copy.scrollIntoViewIfNeeded()
  const box = (await copy.boundingBox())!
  // every corner of Copy is still Copy: the cut is top-left and bottom-right of the block, Copy sits top-right
  for (const [x, y] of [[box.x + 2, box.y + 2], [box.x + box.width - 2, box.y + 2], [box.x + box.width - 2, box.y + box.height - 2]]) {
    expect(await page.evaluate(([px, py]) => Boolean(document.elementFromPoint(px!, py!)?.closest('.td-copy')), [x, y])).toBe(true)
  }
  const next = page.locator('.td-pager a').last()
  await next.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await next.evaluate((a) => a.matches(':focus-visible') && parseFloat(getComputedStyle(a).outlineOffset) < 0)).toBe(true)  // Below 1280px "On this page" is a clipped <details>: its summary draws the ring inside too.
  await page.setViewportSize({ width: 1000, height: 900 })
  const summary = page.locator('.td-toc-inline > summary')
  await summary.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await summary.evaluate((el) => el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineOffset) < 0)).toBe(true)
})

test('Bridge: the home has a mesh patch behind the hero and a web patch behind "What you get", fading out, behind the content', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  const layer = (selector: string) => page.locator(selector).evaluate((el) => {
    const c = getComputedStyle(el, '::before')
    return { image: c.backgroundImage, mask: c.maskImage, events: c.pointerEvents, z: c.zIndex }
  })
  const [mesh, web] = [await layer('.hero'), await layer('.bento-section')]
  expect(mesh.image).toMatch(/linear-gradient.*linear-gradient/)
  expect(web.image).toMatch(/repeating-conic-gradient.*repeating-radial-gradient/)
  for (const patch of [mesh, web]) {
    expect(patch.mask).toMatch(/radial-gradient/) // a patch: it fades out, not a field
    expect(patch.events).toBe('none')
    expect(patch.z).toBe('-1') // behind the text, the console and the cards
  }
  // The patches stay in the column: nothing scrolls sideways, on a desktop or a phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})
