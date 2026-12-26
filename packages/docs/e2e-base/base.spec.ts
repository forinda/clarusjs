// The docs site under a base (/clarusjs/): pages, Markdown links, the theme's nav and sidebar, public files,
// scripts, search, lesson progress and client routes all stay under it.
import { expect, test, type Page } from '@playwright/test'

const BASE = '/clarusjs/'
/** Every same-origin URL a page refers to: links, images (each srcset candidate too), scripts, stylesheets, icons, forms, video posters. */
const urls = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[href], [src], [srcset], [action], [poster]')].flatMap((el) => {
  const raw = [el.getAttribute('href'), el.getAttribute('src'), el.getAttribute('action'), el.getAttribute('poster'), ...(el.getAttribute('srcset') ?? '').split(',').map((c) => c.trim().split(/\s+/)[0])]
  return raw.filter((u): u is string => !!u && u.startsWith('/') && !u.startsWith('//'))
}))

test('pages refer only to URLs under the base, and those load', async ({ page, request }) => {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const seen = new Set<string>()
  for (const path of ['', 'guide/deploy', 'guide/deploy-under-a-path', 'docs-sites/markdown-pages', 'learn/first-page', 'components/dialog']) {
    const res = await page.goto(BASE + path)
    expect(res?.status(), path).toBe(200)
    const found = await urls(page)
    expect(found.filter((u) => !u.startsWith(BASE)), path).toEqual([])
    for (const u of found) seen.add(u.split('#')[0]!)
  }
  // Archived docs versions (/clarusjs/v0.19/…) are other builds, added after this one (clarusjs-docs-versions fetch):
  // under the base (checked above), but not in this build to load
  for (const u of [...seen].filter((x) => !x.includes('/assets/') && !/^\/clarusjs\/v\d+(\.\d+)?\//.test(x)).slice(0, 60)) {
    expect((await request.get(u)).status(), u).toBe(200)
  }
  expect(errors).toEqual([])
  // One srcset on the site (guide/deploy-under-a-path), each candidate under the base
  expect([...seen].filter((u) => u.endsWith('/logo.svg') && u.startsWith(BASE)).length).toBeGreaterThan(0)
  await page.goto(BASE + 'guide/deploy-under-a-path')
  await expect(page.locator('img.base-srcset')).toHaveAttribute('srcset', `${BASE}logo.svg 1x, ${BASE}logo.svg 2x`)
})

test('the sidebar and a Markdown link navigate within the base', async ({ page }) => {
  await page.goto(BASE + 'guide/deploy')
  await page.locator('.td-sidebar a[href$="/guide/routing"]').first().click()
  await expect(page).toHaveURL(/\/clarusjs\/guide\/routing$/)
  await page.locator('main a[href^="/clarusjs/guide/"]').first().click()
  await expect(page).toHaveURL(/\/clarusjs\/guide\//)
})

test('search results link under the base', async ({ page }) => {
  await page.goto(BASE + 'guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('Control+k')
  const dialog = page.locator('dialog.td-search-dialog')
  await dialog.getByRole('combobox', { name: 'Search the docs' }).fill('fragment navig')
  const result = dialog.getByRole('option').first() // the result link is the option itself (#916)
  await expect(result).toContainText('Fragment navigation')
  expect(await result.getAttribute('href')).toMatch(/^\/clarusjs\/guide\/fragment-navigation/)
})

test('lesson progress marks the sidebar\'s lessons under the base', async ({ page }) => {
  await page.goto(BASE + 'learn/progress')
  await expect(page.locator('.td-sidebar ul a[href="/clarusjs/learn/first-page"]')).toHaveAttribute('data-status', 'current')
})

test('a client route (the tour) navigates without leaving the base', async ({ page }) => {
  await page.goto(BASE + 'tour/1')
  const link = page.locator('main a[href^="/clarusjs/tour/2"]').first()
  await link.click()
  await expect(page).toHaveURL(/\/clarusjs\/tour\//)
  expect((await urls(page)).filter((u) => !u.startsWith(BASE))).toEqual([])
})

test('#1530: a client catch-all matches under the base, its folder included', async ({ page }) => {
  await page.goto(BASE + 'demos/files/guide')
  await expect(page.locator('h1.files-path')).toHaveText('/guide')
  await page.locator('a.up').click()
  await expect(page).toHaveURL(/\/clarusjs\/demos\/files$/)
  await expect(page.locator('h1.files-path')).toHaveText('/')
  await page.getByRole('link', { name: 'reference/' }).click()
  await expect(page.locator('h1.files-path')).toHaveText('/reference')
  expect((await urls(page)).filter((u) => !u.startsWith(BASE))).toEqual([])
})

test('deploying under a path (#695): the recipe island fetches its data under the base', async ({ page }) => {
  await page.goto(BASE + 'guide/deploy-under-a-path')
  await expect(page.locator('cl-island[c*="base-fetch"]')).toHaveAttribute('data-cl-ready', '')
  await page.getByRole('button', { name: 'Load the changelog' }).click()
  await expect(page.locator('.base-fetch-url')).toHaveText('/clarusjs/recipes/changelog.json')
  await expect(page.locator('.base-fetch li').first()).toContainText('0.18.0')
})

test('#1594: api() calls an endpoint under the base (the feed recipe)', async ({ page }) => {
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === '/clarusjs/api/demo-posts' && r.request().method() === 'GET')
  await page.goto(BASE + 'guide/fetching-recipes#a-feed-posts-and-likes-optimistic')
  expect((await answer).ok()).toBe(true)
  await expect(page.locator('cl-island[c*="recipe-feed"] li').first()).toContainText(/\S/)
})

test('#669: lesson navigation and the XP chip keep the base', async ({ page }) => {
  await page.goto(BASE + 'learn/first-page#done')
  await expect(page.locator('cl-island[c="lesson-bar"]')).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('a.td-xp-chip')).toHaveAttribute('href', BASE + 'learn/progress')
  await page.locator('.td-lesson-bar button.td-primary', { hasText: 'Next lesson' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}learn/templates$`))
  // Back on a lesson's first step goes to the previous lesson
  await expect(page.locator('cl-island[c="lesson-bar"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-lesson-bar button.td-back').click()
  await expect(page).toHaveURL(new RegExp(`${BASE}learn/first-page$`))
})

test('#1856 review: the page data demo asks its endpoint under the base', async ({ page }) => {
  await page.goto(BASE + 'demos/page-data')
  const card = page.locator('.team-card')
  await expect(page.locator('cl-island[c="team-card"]')).toHaveAttribute('data-cl-ready', '')
  await expect(card.locator('[data-part="team"]')).toHaveText('Team 1')
  const asked = page.waitForRequest((r) => r.url().includes('/api/demo-team'))
  await card.getByRole('button', { name: 'Refresh' }).click()
  expect(new URL((await asked).url()).pathname).toBe(BASE + 'api/demo-team')
  await expect(card.locator('[data-part="team"]')).toHaveText('Team 1 (fetched)')
})
