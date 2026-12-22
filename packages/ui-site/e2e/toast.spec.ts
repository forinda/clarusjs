// Toast layout: the icon, message and buttons line up on the first line, short or long; long words wrap; the info
// icon is a circled "i".
import { expect, test, type Page } from '@playwright/test'

/** Sends a toast with the demo's button of that name, and keeps it (hovered toasts wait). */
async function show(page: Page, button: string) {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  await page.locator('.demo').getByRole('button', { name: button, exact: true }).click()
  const toast = page.locator('[data-part="toast"]').last()
  await toast.hover()
  return toast
}
const box = async (l: import('@playwright/test').Locator) => (await l.boundingBox())!
const middle = async (l: import('@playwright/test').Locator) => {
  const b = await box(l)
  return b.y + b.height / 2
}

test("one line: icon, text and close share a middle (the page's paragraph margins don't reach the message)", async ({
  page,
}) => {
  const toast = await show(page, 'Info')
  const text = await middle(toast.locator('[data-part="toast-message"]'))
  expect(Math.abs((await middle(toast.locator('[data-part="toast-icon"]'))) - text)).toBeLessThanOrEqual(2)
  expect(Math.abs((await middle(toast.locator('[data-part="toast-close"]'))) - text)).toBeLessThanOrEqual(2)
})

test('long text wraps inside the toast; the icon and close stay on its first line', async ({ page }) => {
  const toast = await show(page, 'Long')
  const t = await box(toast)
  const message = toast.locator('[data-part="toast-message"]')
  const m = await box(message)
  expect(m.height).toBeGreaterThan(40) // several lines
  expect(m.x + m.width).toBeLessThanOrEqual(t.x + t.width)
  expect(await message.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const firstLine = m.y + 10
  expect(Math.abs((await middle(toast.locator('[data-part="toast-icon"]'))) - firstLine)).toBeLessThanOrEqual(4)
  expect(Math.abs((await middle(toast.locator('[data-part="toast-close"]'))) - firstLine)).toBeLessThanOrEqual(4)
})

test('the info icon is a circle with an i, like the others a whole shape', async ({ page }) => {
  const toast = await show(page, 'Info')
  const d = await toast.locator('[data-part="toast-icon"] path').getAttribute('d')
  expect(d).toMatch(/a10 10|A10 10/i) // the circle
})

test('#863: a toast raised in an open modal dialog shows above it, and its action works there', async ({ page }) => {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  await page.locator('.demo').getByRole('button', { name: 'In a dialog…' }).click()
  const dialog = page.locator('dialog#toast-dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete project' }).click()
  await expect(page.locator('.demo .out')).toHaveText('1')
  await page.getByRole('button', { name: 'Undo' }).click({ timeout: 3000 })
  await expect(page.locator('.demo .out')).toHaveText('0')
  await expect(dialog).toBeVisible() // the dialog stays open
  // Closed: the list goes back to its region
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.locator('.demo').getByRole('button', { name: 'Delete project' }).click()
  await page.getByRole('button', { name: 'Undo' }).click({ timeout: 3000 })
  await expect(page.locator('.demo .out')).toHaveText('0')
})

test('#863 review: a region taken out of the page takes its list with it, out of the dialog', async ({ page }) => {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  await page.locator('.demo').getByRole('button', { name: 'In a dialog…' }).click()
  const dialog = page.locator('dialog#toast-dialog')
  await dialog.getByRole('button', { name: 'Delete project' }).click()
  await expect(dialog.locator('[data-part="toast-list"]')).toHaveCount(1) // moved in
  await page.evaluate(() => document.querySelector('[data-part="toast-region"]')!.remove())
  await dialog.getByRole('button', { name: 'Delete project' }).click() // a render: the region sees it's gone
  await expect(dialog.locator('[data-part="toast-list"]')).toHaveCount(0)
})

test('#863 review: a region attaching with modals already open puts the list in the one that has focus, not the last in the page', async ({ page }) => {
  // Hold the region's module so it attaches only after the dialogs are open.
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route(/toast-region[^/]*\.js/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  // B, after the demo's dialog in the page, opens first; the demo's dialog opens last and takes focus.
  await page.evaluate(() => {
    const b = document.createElement('dialog')
    b.id = 'dlg-b'
    b.innerHTML = '<button>B</button>'
    document.body.append(b)
    b.showModal()
    ;(document.querySelector('dialog#toast-dialog') as HTMLDialogElement).showModal()
  })
  release()
  await page.locator('cl-island[c="toast-region"][data-cl-ready]').waitFor({ state: 'attached' })
  const dialog = page.locator('dialog#toast-dialog')
  await dialog.getByRole('button', { name: 'Delete project' }).click()
  await expect(dialog.locator('[data-part="toast-list"]')).toHaveCount(1)
  await expect(page.locator('#dlg-b [data-part="toast-list"]')).toHaveCount(0)
})

test('#863 review: with nested modals open before the region attaches, the list goes into the inner one', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route(/toast-region[^/]*\.js/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  // The demo's dialog inside an outer one: both contain focus, the inner one is on top.
  await page.evaluate(() => {
    const outer = document.createElement('dialog')
    outer.id = 'dlg-outer'
    document.body.append(outer)
    const inner = document.querySelector('dialog#toast-dialog') as HTMLDialogElement
    outer.append(inner)
    outer.showModal()
    inner.showModal()
  })
  release()
  await page.locator('cl-island[c="toast-region"][data-cl-ready]').waitFor({ state: 'attached' })
  const dialog = page.locator('dialog#toast-dialog')
  await dialog.getByRole('button', { name: 'Delete project' }).click()
  await expect(dialog.locator('[data-part="toast-list"]')).toHaveCount(1)
})

// #910 item 3: a dismissed toast fades and collapses before it goes, so the toasts above it slide into its place instead
// of jumping; a new one fades in. Under reduced motion it goes at once.
test('#910: a dismissed toast leaves over time and the one above slides down into its place; reduced motion removes it at once', async ({ page }) => {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  const demo = page.locator('.demo')
  await demo.getByRole('button', { name: 'Save', exact: true }).click()
  await demo.getByRole('button', { name: 'Fail', exact: true }).click()
  const toasts = page.locator('[data-part="toast"]')
  await expect(toasts).toHaveCount(2)
  await page.waitForTimeout(400) // the second has finished coming in
  // The list is anchored at the bottom: the one above the dismissed (last) one slides down into its place.
  const above = toasts.first()
  const before = (await above.boundingBox())!.y
  // Where the one above is a frame after the click, read in the page: the runner's own round trips can outlast the slide
  const first = await above.elementHandle()
  const frameAfter = toasts.last().evaluate((el, first) => new Promise<{ y: number; there: boolean; ending: boolean; inert: boolean }>((done) => {
    el.querySelector('[data-part="toast-close"]')!.addEventListener('click', () => requestAnimationFrame(() => done({
      y: (first as Element).getBoundingClientRect().y, there: el.isConnected, ending: el.hasAttribute('data-ending-style'), inert: (el as HTMLElement).inert,
    })), { once: true })
  }), first)
  await toasts.last().locator('[data-part="toast-close"]').click()
  const { y: soon, there, ending, inert } = await frameAfter
  // A frame on: still there, leaving (data-ending-style), not focusable, and the other hasn't jumped
  expect({ there, ending, inert }).toEqual({ there: true, ending: true, inert: true })
  await expect(toasts).toHaveCount(1)
  const after = (await page.locator('[data-part="toast"]').first().boundingBox())!.y
  expect(Math.abs(after - before)).toBeGreaterThan(20) // it moved into the gap
  expect(Math.abs(soon - before)).toBeLessThan(Math.abs(after - before)) // over time, not at once

  // While dragged, it follows the pointer: transform has no transition then (#1590 review); the rest still do.
  const during = await toasts.first().evaluate((el) => { el.setAttribute('data-swiping', ''); const p = getComputedStyle(el).transitionProperty; el.removeAttribute('data-swiping'); return p })
  expect(during).not.toContain('transform')
  expect(during).toContain('opacity')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await demo.getByRole('button', { name: 'Info', exact: true }).click()
  await expect(toasts).toHaveCount(2)
  // Timed in the page, click to removal (#1590 review): the runner's own delays aren't the toast's.
  await toasts.last().evaluate((el) => {
    const w = window as { __gone?: Promise<number> }
    w.__gone = new Promise((done) => {
      el.querySelector('[data-part="toast-close"]')!.addEventListener('click', () => {
        const t0 = performance.now()
        new MutationObserver((_, o) => { if (!el.isConnected) { o.disconnect(); done(performance.now() - t0) } }).observe(el.parentNode!, { childList: true })
      })
    })
  })
  await toasts.last().locator('[data-part="toast-close"]').click()
  await expect(toasts).toHaveCount(1)
  expect(await page.evaluate(() => (window as { __gone?: Promise<number> }).__gone)).toBeLessThan(150)
})
