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
  let freed = false
  const held = new Promise<void>((done) => (release = () => { freed = true; done() }))
  let gaveUp = false // the hold's own timeout let a chunk go: the test proves nothing then
  page.on('request', (r) => {
    asked.add(new URL(r.url()).pathname)
    if (fresh.every((f) => asked.has(f))) release()
  })
  for (const src of islands.filter((s) => !loaded.includes(s))) {
    await page.route(`**${src}`, async (route) => {
      await Promise.race([held, new Promise((r) => setTimeout(r, 10_000)).then(() => { if (!freed) gaveUp = true })])
      await route.continue()
    })
  }
  await page.evaluate((t) => navigation.navigate(t), target)
  await expect(page).toHaveURL(new RegExp(`${target}$`))
  await expect.poll(() => fresh.filter((f) => !asked.has(f)), { timeout: 8_000 }).toEqual([])
  expect(gaveUp, 'the imports were asked for while their islands\' chunks were held').toBe(false)
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped in, not loaded
})

// #834 P2: a page's own load lists the same in its head, with the islands' chunks: they download while the navigation
// script is still on its way, not one round trip after each other. An island that waits (attach="visible") isn't listed.
test('#834 P2: a first load requests its islands\' chunks and their imports while the navigation script is held', async ({ page }) => {
  const target = '/guide/lazy-attach' // islands that attach at once (the header's) and one attach="visible"
  const html = await (await page.request.get(target)).text()
  const head = html.slice(0, html.indexOf('</head>'))
  const listed = [...head.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]!)
  const now = [...new Set([...html.matchAll(/<cl-island\b(?![^>]*\sa=")[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]!))]
  const later = [...new Set([...html.matchAll(/<cl-island\b(?=[^>]*\sa=")[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]!))].filter((s) => !now.includes(s))
  const nav = /<script type="module" src="([^"]+)"><\/script>/.exec(html)![1]!
  expect(now.length).toBeGreaterThan(0)
  expect(later.length, 'an island that waits').toBeGreaterThan(0)
  for (const src of now) expect(listed).toContain(src)
  for (const src of later) expect(listed).not.toContain(src)

  // the navigation script held until every listed module was asked for: only the links can ask for them then
  const asked = new Set<string>()
  let release!: () => void
  let freed = false
  let early: string[] = [] // what was asked for by the time the script is let go: later ones may load after it
  const held = new Promise<void>((done) => (release = () => { freed = true; early = [...asked]; done() }))
  let gaveUp = false
  page.on('request', (r) => {
    asked.add(new URL(r.url()).pathname)
    if (!freed && listed.every((l) => asked.has(l))) release()
  })
  await page.route(`**${nav}`, async (route) => {
    await Promise.race([held, new Promise((r) => setTimeout(r, 10_000)).then(() => { if (!freed) gaveUp = true })])
    await route.continue()
  })
  await page.goto(target)
  await expect.poll(() => listed.filter((l) => !asked.has(l)), { timeout: 12_000 }).toEqual([])
  expect(gaveUp, 'the modules were asked for while the navigation script was held').toBe(false)
  for (const src of later) expect(early, `${src} waits for its island`).not.toContain(src)
})
