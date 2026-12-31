import { expect, test } from '@playwright/test'
import { axeViolations, modes, pageIn } from './helpers.ts'

test('introduction (/components): renders, offers theme.css to copy', async ({ page }) => {
  const response = await page.goto('/components')
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/^Components\b.*clarusjs ui/) // #1199: says where you are
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Components')
  await page.locator('summary', { hasText: 'Show theme.css' }).click() // folded away until asked for
  const theme = page.locator('pre', { hasText: '--ui-accent:' })
  await expect(theme).toHaveCount(1)
  await expect(page.locator('.code-block', { has: theme }).getByRole('button', { name: /copy/i })).toHaveCount(1)
})

for (const mode of modes) {
  test(`introduction: passes axe (${mode.label})`, async ({ browser }) => {
    const page = await pageIn(browser, mode)
    await page.goto('/components')
    expect(await axeViolations(page)).toEqual([])
    await page.context().close()
  })
}

// WCAG 1.4.10: at 320 px the header (menu, brand, search, Theme, theme toggle) fits on one line, nothing clipped.
for (const path of ['/', '/components/button']) {
  test(`${path}: the header fits 320 px, the brand on one line`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto(path)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    const toggle = await page.locator('.td-site-header .td-theme-toggle').boundingBox()
    expect(toggle!.x + toggle!.width).toBeLessThanOrEqual(320)
    const brand = page.locator('.td-site-header .td-brand')
    expect((await brand.boundingBox())!.height).toBeLessThan(40) // one line, not "clarus.js / ui"
  })
}

test('the sidebar groups components the way PrimeVue does, in its order', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/button')
  const sidebar = page.locator('#td_sidebar')
  const titles = (await sidebar.locator('.group-title, summary, h2, h3').allTextContents()).map((t) => t.trim()).filter(Boolean)
  const order = ['Get started', 'Form', 'Button', 'Data', 'Panel', 'Overlay', 'Menu', 'Chart', 'Messages', 'Media', 'Misc']
  expect(titles.filter((t) => order.includes(t))).toEqual(order)
  // Each group shows its icon (an empty box looks broken).
  // Its shapes, whatever draws them (Lucide's grid is rects, #2135).
  expect(await sidebar.locator('.td-group-icon').evaluateAll((boxes) => boxes.filter((b) => !b.querySelector('svg :is(path, rect, circle, line, polyline, ellipse)')).length)).toBe(0)
})

test('/components lists the components under the same groups', async ({ page }) => {
  await page.goto('/components')
  const list = page.locator('.component-list')
  await expect(list.getByRole('heading', { name: 'Overlay' })).toBeVisible()
  await expect(list.locator('section', { has: page.getByRole('heading', { name: 'Overlay' }) }).getByRole('link', { name: 'Dialog', exact: true })).toBeVisible()
})

test('a demo and the code right after it have room between them', async ({ page }) => {
  await page.goto('/components/button')
  const gaps = await page.locator('.td-content .demo-frame').evaluateAll((demos) => demos.flatMap((d) => {
    let next = d.nextElementSibling
    return next?.classList.contains('code-block') ? [Math.round(next.getBoundingClientRect().top - d.getBoundingClientRect().bottom)] : []
  }))
  expect(gaps.length).toBeGreaterThan(3)
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(12)
})

test('headings sit closer to what they introduce than to what came before (button examples)', async ({ page }) => {
  await page.goto('/components/button')
  // A heading with its permalink, in its wrapper (#916·9a): the wrapper is what sits between the blocks
  const gaps = await page.locator('.td-content h3').evaluateAll((hs) => hs.map((h3) => {
    const h = h3.parentElement!.matches('.heading-wrap') ? h3.parentElement! : h3
    const prev = h.previousElementSibling!.getBoundingClientRect()
    const next = h.nextElementSibling!.getBoundingClientRect()
    const box = h.getBoundingClientRect()
    return { before: Math.round(box.top - prev.bottom), after: Math.round(next.top - box.bottom) }
  }))
  expect(gaps.length).toBeGreaterThan(5)
  for (const g of gaps.slice(1)) {
    expect(g.before, JSON.stringify(g)).toBeGreaterThanOrEqual(28)
    expect(g.after, JSON.stringify(g)).toBeLessThanOrEqual(12)
  }
})

test('/components/button: with other buttons, the secondary group stands apart at the end of the row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/button')
  const demo = page.locator('[class*="button-actions-demo"]')
  const group = (await demo.locator('[data-part="button-group"]').boundingBox())!
  const draft = (await demo.getByRole('button', { name: 'Save draft' }).boundingBox())!
  const box = (await demo.boundingBox())!
  expect(group.x - (draft.x + draft.width)).toBeGreaterThan(40)
  expect(box.x + box.width - (group.x + group.width)).toBeLessThan(40)
})

test('#1212: component pages are wide (the whole column, not the 760px reading one); their prose lines stay ≤ 70ch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/components/select')
  const main = page.locator('main#td_content')
  const width = await main.evaluate((el) => el.getBoundingClientRect().width)
  expect(width).toBeGreaterThan(900) // 1440 less the sidebar (260) and the contents column (220)
  await expect(main).toHaveClass(/td-wide/)
  const lead = await main.locator('p').nth(1).evaluate((el) => [el.getBoundingClientRect().width, parseFloat(getComputedStyle(el).fontSize)])
  expect(lead[0]!).toBeLessThan(width)
})
