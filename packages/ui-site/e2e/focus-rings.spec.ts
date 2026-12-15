// One ring per focus: a box that holds a text entry (an input group, a combobox's or chip input's control, a number
// field's group, a date's or time's segments, the editor) shows the ring for its entry, which draws none; a button
// inside such a box draws its own ring, and the box none. Before, both did: two nested rings.
import { expect, test } from '@playwright/test'

/** Each focused element in <main> reached with Tab, and how many rings it and its ancestors draw (outlines). */
async function rings(page: import('@playwright/test').Page, tabs = 40) {
  await page.evaluate(() => {
    const main = document.querySelector('main')!
    main.setAttribute('tabindex', '-1')
    main.focus()
  })
  const seen: { el: string; rings: number }[] = []
  for (let i = 0; i < tabs; i++) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || !el.closest('main')) return null
      const ringed = (e: Element) => getComputedStyle(e).outlineStyle !== 'none' && parseFloat(getComputedStyle(e).outlineWidth) > 0
      let n = 0
      for (let a: Element | null = el; a && a.tagName !== 'MAIN'; a = a.parentElement) if (ringed(a)) n++
      return { el: `${el.tagName.toLowerCase()}[${el.getAttribute('data-part') ?? el.getAttribute('role') ?? ''}]`, rings: n }
    })
    if (r) seen.push(r)
  }
  return seen
}

for (const name of ['input', 'input-group', 'number-field', 'chip-input', 'combobox', 'autocomplete', 'date-field', 'time-field', 'direction']) {
  test(`/components/${name}: every focused control has exactly one ring around it`, async ({ page }) => {
    await page.goto(`/components/${name}`)
    await page.waitForLoadState('networkidle')
    const seen = await rings(page)
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.filter((s) => s.rings !== 1)).toEqual([])
  })
}

/** How many rings the focused element and its ancestors draw. */
const ringsAtFocus = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    let n = 0
    for (let a: Element | null = document.activeElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a)
      if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) n++
    }
    return n
  })

test('/components/editor: the editor\'s box rings for its text, the text itself none; a tool rings alone', async ({ page }) => {
  await page.goto('/components/editor')
  const demo = page.locator('.demo').first()
  await demo.getByRole('textbox', { name: 'Notes' }).click()
  await expect(demo.locator('[contenteditable=true]')).toBeFocused()
  expect(await ringsAtFocus(page)).toBe(1)
  await page.keyboard.press('Shift+Tab') // to the toolbar
  expect(await ringsAtFocus(page)).toBe(1)
})

test('the chat composer block: its box rings for the message, a button below rings alone', async ({ page }) => {
  await page.goto('/view/chat-composer')
  const block = page.locator('.chat')
  await block.getByRole('textbox', { name: 'Message' }).click()
  await expect(block.locator('[contenteditable=true]')).toBeFocused()
  expect(await ringsAtFocus(page)).toBe(1)
  await page.keyboard.press('Tab')
  expect(await ringsAtFocus(page)).toBe(1)
})
