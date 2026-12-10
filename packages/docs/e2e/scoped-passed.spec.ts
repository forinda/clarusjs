// #825, #826: content passed to a child component is styled by the parent's <style scoped> wherever the child puts it,
// while the parent's :scope rule stays on its own top-level element; a style passed to an island whose top-level
// element binds [style.color] stays through attach and colour updates.
import { expect, test } from '@playwright/test'

test('#826: the parent\'s scoped rule reaches its content inside a child; its :scope rule stays on its own element', async ({ page }) => {
  await page.goto('/guide/styles')
  const demo = page.locator('.scope-slot-demo')
  const note = demo.locator('.slot-note')
  // Inside the child's own element (.scope-box-body), the parent's .slot-note rule applies
  await expect(note.locator('xpath=..')).toHaveClass(/\bscope-box-body\b/)
  const accent = await demo.evaluate((el) => getComputedStyle(el).borderTopColor)
  expect(await note.evaluate((el) => getComputedStyle(el).color)).toBe(accent)
  // :scope is the demo's own element: dashed border there, none on the content passed to the box
  await expect(demo).toHaveCSS('border-top-style', 'dashed')
  await expect(note).toHaveCSS('border-top-style', 'none')
  await expect(note).toHaveCSS('padding-top', '0px')
  // The child's own element in between gets none of the parent's rules
  await expect(demo.locator('.scope-box-body')).toHaveCSS('border-top-style', 'none')
})

const passed = async (label: import('@playwright/test').Locator) => {
  await expect(label).toHaveCSS('font-style', 'italic')
  await expect(label).toHaveCSS('padding-left', '8px')
}

test('#825: a style passed to an island whose root binds [style.color] is there before attach', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/components')
  const label = page.locator('.tone-label')
  await passed(label)
  const accent = await page.evaluate(() => { const i = document.body.appendChild(document.createElement('i')); i.style.color = 'var(--accent)'; const c = getComputedStyle(i).color; i.remove(); return c })
  await expect(label).toHaveCSS('color', accent)
  await context.close()
})

test('#825: the passed style stays after attach and after the island changes its colour', async ({ page }) => {
  await page.goto('/guide/components')
  const island = page.locator('cl-island[c="tone-label"]')
  await expect(island).toHaveAttribute('data-cl-ready', '')
  const label = island.locator('.tone-label')
  await passed(label)
  const before = await label.evaluate((el) => getComputedStyle(el).color)
  await label.getByRole('button').click()
  await expect.poll(() => label.evaluate((el) => getComputedStyle(el).color)).not.toBe(before)
  await passed(label)
})
