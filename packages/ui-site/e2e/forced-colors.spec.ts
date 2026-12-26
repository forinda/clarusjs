// Forced colours (Windows High Contrast) drop backgrounds and box-shadows: a switch keeps a CanvasText border and a
// Highlight track and thumb when on, the sidebar's current page an underline, and a selected tab and a highlighted
// option a Highlight fill.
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

// #828-1: a selected tab and a highlighted option were a colour and a tint only, both gone in forced colours. Each is
// a Highlight fill there with HighlightText, no Canvas backplate behind it, and what's inside in its colour.
type Look = { bg: string; fg: string; border: string; adjust: string; highlight: string; inner: boolean }
const look = (el: Element): Look => {
  const probe = document.body.appendChild(document.createElement('i'))
  probe.style.background = 'Highlight'
  const highlight = getComputedStyle(probe).backgroundColor
  probe.remove()
  const cs = getComputedStyle(el)
  const inner = [...el.querySelectorAll('*')].every((e) => getComputedStyle(e).color === cs.color)
  return { bg: cs.backgroundColor, fg: cs.color, border: cs.borderBottomColor, adjust: cs.forcedColorAdjust, highlight, inner }
}

test('forced colours (#828-1): the selected tab is a Highlight fill, the others are not', async ({ page }) => {
  await page.goto('/components/tabs')
  const tab = (selected: boolean) => page.locator(`.demo [data-part='tab'][aria-selected='${selected}']`).first()
  const on = await tab(true).evaluate(look), off = await tab(false).evaluate(look)
  expect(on.bg, 'selected: Highlight').toBe(on.highlight)
  expect(on.adjust, 'no backplate behind the text').toBe('none')
  expect(on.inner, 'everything inside in HighlightText').toBe(true)
  expect(off.bg, 'unselected: no Highlight').not.toBe(on.highlight)
  expect([on.bg, on.fg, on.border], 'selected differs from unselected').not.toEqual([off.bg, off.fg, off.border])
})

// A filled state has no Canvas backplate (forced-color-adjust: none), so --ui-ring would draw the focus ring in an
// author colour: it is CanvasText there, over the shared ring's colour.
for (const [name, route, sel, attr] of [
  ['selected tab', '/components/tabs', ".demo [data-part='tab']", 'aria-selected'],
  ['pressed toggle item', '/components/toggle', ".demo :is([data-part='toggle'], [data-part='toggle-item'])", 'aria-pressed'],
  ['pressed editor tool', '/components/editor', ".demo [data-part='tool']", 'aria-pressed'],
] as const)
  test(`forced colours: a focused ${name} draws its ring in CanvasText`, async ({ page }) => {
    await page.goto(route)
    const item = page.locator(sel).first()
    await item.waitFor()
    await item.evaluate((el, attr) => { el.setAttribute(attr, 'true'); el.removeAttribute('disabled') }, attr) // an editor tool waits for the field
    await page.keyboard.press('Shift') // keyboard modality: a scripted focus then shows the ring
    await item.focus()
    const [outline, canvasText, visible] = await item.evaluate((el) => {
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.color = 'CanvasText'
      const c = getComputedStyle(probe).color
      probe.remove()
      return [getComputedStyle(el).outlineColor, c, el.matches(':focus-visible')]
    })
    expect(visible, 'focus-visible').toBe(true)
    expect(outline).toBe(canvasText)
  })

for (const [name, route, label] of [['combobox', '/components/combobox', 'Fruit'], ['autocomplete', '/components/autocomplete', 'City']] as const)
  test(`forced colours (#828-1): the ${name}'s highlighted option is a Highlight fill, the others are not`, async ({ page }) => {
    await page.goto(route)
    await page.locator(`cl-island[c="${name}"][data-cl-ready]`).first().waitFor({ state: 'attached' })
    const input = page.getByRole('combobox', { name: label, exact: true })
    await input.click()
    if (name === 'autocomplete') await input.pressSequentially('b')
    await input.press('ArrowDown')
    const list = page.getByRole('listbox', { name: label, exact: true })
    const options = list.locator("[data-part='option']")
    await expect(options.and(page.locator('[data-highlighted]'))).toHaveCount(1)
    expect(await options.count()).toBeGreaterThan(1)
    const on = await options.and(page.locator('[data-highlighted]')).evaluate(look)
    const off = await options.and(page.locator(':not([data-highlighted])')).first().evaluate(look)
    expect(on.bg, 'highlighted: Highlight').toBe(on.highlight)
    expect(on.adjust, 'no backplate behind the text').toBe('none')
    expect(on.inner, 'everything inside in HighlightText').toBe(true)
    expect(off.bg, 'the others: no Highlight').not.toBe(on.highlight)
  })

// The states main added since: a listbox's highlighted option, a segmented control's pressed item and the calendar's
// picked day are a Highlight fill too (the state set on one item, cleared on the next).
for (const [name, route, sel, attr, on, off] of [
  ['listbox option', '/components/listbox', ".demo [data-part='listbox'] [data-part='option']", 'data-highlighted', '', null],
  ['segmented control item', '/components/toggle', ".demo [data-variant='segmented'] [data-part='toggle-item']", 'aria-pressed', 'true', 'false'],
  ['calendar day', '/components/calendar', ".demo [data-part='calendar-day']:not([aria-disabled='true'])", 'aria-pressed', 'true', 'false'],
] as const)
  test(`forced colours: a ${name} in its selected state is a Highlight fill, the others are not`, async ({ page }) => {
    await page.goto(route)
    const items = page.locator(sel)
    await items.nth(1).waitFor()
    // its island attached first: attaching writes the state attribute this test sets (a CI run under load attached later)
    await expect(items.first().locator('xpath=ancestor::cl-island[1]')).toHaveAttribute('data-cl-ready', '')
    await items.first().evaluate((_, [sel, attr, on, off]) => {
      const [a, b] = document.querySelectorAll(sel!)
      a!.setAttribute(attr!, on!)
      if (off === null) b!.removeAttribute(attr!); else b!.setAttribute(attr!, off!)
    }, [sel, attr, on, off] as const)
    const a = await items.nth(0).evaluate(look), b = await items.nth(1).evaluate(look)
    expect(a.bg, 'selected: Highlight').toBe(a.highlight)
    expect(a.adjust, 'no backplate behind the text').toBe('none')
    expect(a.inner, 'everything inside in HighlightText').toBe(true)
    expect(b.bg, 'the others: no Highlight').not.toBe(a.highlight)
  })

test('forced colours: the calendar\'s days between a range\'s ends have a Highlight border', async ({ page }) => {
  await page.goto('/components/calendar')
  const day = page.locator(".demo [data-part='calendar-day']").nth(10)
  await day.waitFor()
  await day.evaluate((el) => el.setAttribute('data-between', 'true'))
  const [width, color, highlight] = await day.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = 'Highlight'
    const h = getComputedStyle(probe).color
    probe.remove()
    return [parseFloat(getComputedStyle(el).borderTopWidth), getComputedStyle(el).borderTopColor, h]
  })
  expect(width).toBeGreaterThan(0)
  expect(color).toBe(highlight)
})
