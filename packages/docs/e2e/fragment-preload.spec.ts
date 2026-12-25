// #906 proposal 1: a fragment lists what its islands import (<link rel="modulepreload">), and the navigator imports
// those modules as the fragment arrives, beside the islands' own chunks: an import the first page never loaded is
// requested while the island chunk that imports it is still on its way, not one round trip after it.
import { expect, test } from '@playwright/test'

test('#906: a fragment navigation requests its islands\' imports while their chunks are still loading', async ({ page }) => {
  const target = '/guide/fetching'
  await page.goto('/')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true })
  const frag = await page.evaluate(async (t) => (await fetch(`${t}/index.frag.html`)).text(), target)
  const listed = [...frag.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]!)
  const islands = [...new Set([...frag.matchAll(/<cl-island\b(?![^>]*\sa=")[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]!))]
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname))
  const fresh = listed.filter((l) => !loaded.includes(l))
  expect(fresh.length, 'an import the home page never loaded').toBeGreaterThan(0)

  // The island chunks are held until the listed imports have been asked for: they can only be, then, by the list
  const asked = new Set<string>()
  let release!: () => void
  const held = new Promise<void>((done) => (release = done))
  page.on('request', (r) => {
    asked.add(new URL(r.url()).pathname)
    if (fresh.every((f) => asked.has(f))) release()
  })
  for (const src of islands.filter((s) => !loaded.includes(s))) {
    await page.route(`**${src}`, async (route) => {
      await Promise.race([held, new Promise((r) => setTimeout(r, 5_000))])
      await route.continue()
    })
  }
  await page.evaluate((t) => navigation.navigate(t), target)
  await expect(page).toHaveURL(new RegExp(`${target}$`))
  await expect.poll(() => fresh.filter((f) => !asked.has(f)), { timeout: 4_000 }).toEqual([])
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped in, not loaded
})
