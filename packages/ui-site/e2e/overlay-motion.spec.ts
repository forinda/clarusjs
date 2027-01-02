// #863 item 5, #910 items 4–5: overlays fade and scale in and out with CSS only (the exit runs in the top layer, kept
// shown by display/overlay allow-discrete), the sheet slides out as it slid in, accordion panels open to their height;
// none of it under reduced motion.
import { expect, test, type Locator, type Page } from '@playwright/test'

type Act = 'showModal' | 'close' | 'showPopover' | 'hidePopover' | 'unhide' | 'hide' | 'open' | 'shut'

/** Runs `act` on the element, then reads its opacity, display, height and running transitions two frames later (a
 * transition's first frames can still hold its start value, so the tests check it runs, not how far it got). */
function frameAfter(el: Locator, act: Act) {
  return el.evaluate(async (node, act) => {
    const n = node as HTMLDialogElement & HTMLDetailsElement
    if (act === 'unhide' || act === 'hide') n.hidden = act === 'hide'
    else if (act === 'open' || act === 'shut') n.open = act === 'open'
    else n[act]()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const s = getComputedStyle(n)
    return { opacity: Number(s.opacity), display: s.display, translate: s.translate, height: n.getBoundingClientRect().height, running: n.getAnimations().map((a) => (a as CSSTransition).transitionProperty) }
  }, act)
}

/** Runs `act` on a disclosure, then its height right away and at each of the next frames (#2180): a busy runner's first
 * frames can still hold the start height, so a test looks for one frame mid-way, not at the first. */
function heightsAfter(el: Locator, act: 'open' | 'shut', frames = 40) {
  return el.evaluate(async (node, { act, frames }) => {
    const n = node as HTMLDetailsElement
    n.open = act === 'open'
    const heights = [n.getBoundingClientRect().height]
    for (let i = 0; i < frames; i++) {
      await new Promise(requestAnimationFrame)
      heights.push(n.getBoundingClientRect().height)
    }
    return heights
  }, { act, frames })
}

const overlays: [string, (page: Page) => Locator, Act, Act][] = [
  ['dialog', (page) => page.locator('.demo:not(.example) dialog').first(), 'showModal', 'close'],
  ['popover', (page) => page.locator('.demo:not(.example) [data-part="popover"]').first(), 'showPopover', 'hidePopover'],
  ['tooltip', (page) => page.locator('.demo:not(.example) [data-part="tooltip"]').first(), 'showPopover', 'hidePopover'],
  ['menu', (page) => page.locator('.demo:not(.example) [data-part="menu-list"]').first(), 'showPopover', 'hidePopover'],
  ['combobox', (page) => page.locator('.demo:not(.example) [data-part="combobox"] [data-part="listbox"]').first(), 'unhide', 'hide'],
]

for (const [name, find, open, close] of overlays) {
  test(`${name}: fades in and out (still shown while it fades out), at once under reduced motion`, async ({ page }) => {
    await page.goto(`/components/${name}`)
    await page.waitForLoadState('networkidle') // its islands, if any, attached
    const el = find(page)
    const opening = await frameAfter(el, open)
    expect(opening.running).toEqual(expect.arrayContaining(['opacity', 'scale']))
    await expect(el).toHaveCSS('opacity', '1')
    const closing = await frameAfter(el, close)
    expect(closing.display).not.toBe('none') // the exit plays
    expect(closing.running).toEqual(expect.arrayContaining(['opacity', 'display']))
    await expect(el).toBeHidden()

    // #911·6: under reduced motion it still fades (no motion), but doesn't scale, and closes at once
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reduced = await frameAfter(el, open)
    expect(reduced.running).not.toContain('scale')
    expect(reduced.running.every((p) => ['opacity', 'color', 'background-color', 'border-color', 'outline-color', 'box-shadow'].includes(p)), reduced.running.join()).toBe(true)
    await expect(el).toHaveCSS('opacity', '1')
    expect((await frameAfter(el, close)).display).toBe('none')
  })
}

test('sheet: slides out as it slid in (a transition both ways), at once under reduced motion', async ({ page }) => {
  await page.goto('/components/sheet')
  await page.waitForLoadState('networkidle')
  const sheet = page.locator('.demo:not(.example) dialog[data-side]').first()
  const opening = await frameAfter(sheet, 'showModal')
  expect(opening.running).toContain('translate') // on its way in
  await expect(sheet).toHaveCSS('translate', 'none')
  const closing = await frameAfter(sheet, 'close')
  expect(closing.display).not.toBe('none')
  expect(closing.running).toContain('translate') // on its way out
  await expect(sheet).toBeHidden()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect((await frameAfter(sheet, 'showModal')).running).toEqual([])
  expect((await frameAfter(sheet, 'close')).display).toBe('none')
})

for (const name of ['accordion', 'collapsible']) test(`${name}: opens to its height over a few frames, at once under reduced motion`, async ({ page }) => {
  await page.goto(`/components/${name}`)
  // The first closed one, marked so the locator keeps it once it opens
  await page.locator(`[data-part="${name === 'accordion' ? 'accordion-item' : name}"]:not([open], [data-disabled])`).first().evaluate((n) => n.setAttribute('data-test', 'item'))
  const item = page.locator('[data-test="item"]')
  const height = () => item.evaluate((n) => n.getBoundingClientRect().height)
  const closed = await height()
  const opening = await heightsAfter(item, 'open')
  await page.waitForTimeout(400)
  const full = await height()
  expect(full).toBeGreaterThan(closed + 20)
  // Some frame mid-way: it grew over frames, not in one jump (#2180: not the first frame, which may not have moved yet)
  expect(opening.filter((h) => h > closed && h < full - 5), `heights: ${opening.join(', ')}`).not.toEqual([])
  const closing = await heightsAfter(item, 'shut')
  expect(closing.filter((h) => h > closed && h < full), `heights: ${closing.join(', ')}`).not.toEqual([]) // closing, not shut at once
  await expect.poll(height).toBe(closed)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect((await frameAfter(item, 'open')).height).toBe(full)
})

// #910: in an exclusive group one item closes as another opens. With margins inside a panel (a paragraph's), the
// heights tweened, then the group jumped by the margin in the last frame; the panel is a flow-root now, so they stay in it.
test('accordion: an exclusive swap ends without a jump', async ({ page }) => {
  await page.goto('/components/accordion')
  const group = page.locator('.demo').filter({ has: page.locator('[data-part="accordion-item"][open]') }).first()
  // The same content in both panels, with margins: the group's height should not move at all.
  await group.evaluate((g) => {
    for (const panel of g.querySelectorAll('[data-part="panel"]')) panel.innerHTML = '<p style="margin: 15px 0">One</p><p style="margin: 15px 0">Two</p>'
  })
  const steps = await group.evaluate((g) => new Promise<number[]>((done) => {
    const closed = [...g.querySelectorAll('details')].find((d) => !d.open)!
    const ys: number[] = []
    closed.querySelector('summary')!.click()
    const t0 = performance.now()
    const tick = () => {
      ys.push(g.getBoundingClientRect().height)
      if (performance.now() - t0 < 500) requestAnimationFrame(tick)
      else done(ys.slice(1).map((y, i) => Math.abs(y - ys[i]!)))
    }
    requestAnimationFrame(tick)
  }))
  expect(Math.max(...steps)).toBeLessThan(4)
})
