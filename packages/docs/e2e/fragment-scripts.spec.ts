// #904·8: inline scripts in the swapped region run when a page arrives by a fragment swap, as on a load (an embed's
// script, a widget's setup); data scripts (JSON) stay data.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// The fragment these tests change, as built (the preview serves dist/client): read from disk, not by route.fetch(), a
// round trip through the test runner that under a full run could take longer than an assertion's 5 s, leaving the
// click's swap unanswered (#2179)
const lists = () => readFileSync(new URL('../dist/client/guide/lists/index.frag.html', import.meta.url), 'utf8')

test('#904·8: a fragment swap runs the new region\'s inline scripts once each, and leaves data scripts alone', async ({ page }) => {
  const scripts = '<script>window.__ran = (window.__ran || 0) + 1; document.body.dataset.ran = String(window.__ran)</script>'
    + '<script type="module">window.__mod = (window.__mod || 0) + 1</script>'
    + '<script type="application/json" id="data-x">{"a":1}</script>'
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = lists()
    await route.fulfill({ contentType: 'text/html', body: html.includes('</body>') ? html.replace('</body>', `${scripts}</body>`) : html + scripts })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect.poll(() => page.evaluate(() => [(window as any).__ran, (window as any).__mod])).toEqual([1, 1])
  expect(await page.evaluate(() => JSON.parse(document.getElementById('data-x')!.textContent!))).toEqual({ a: 1 })
})

test('#904·8: a swap skips a script inside <noscript>, and on a page with a nonce one without that nonce', async ({ page }) => {
  // The first page's policy uses a nonce (its own inline script carries it)
  await page.route('**/guide/holes', async (route) => {
    const html = await (await route.fetch()).text()
    // a real policy (review): the browser hides a nonce attribute once its script is in the page
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "script-src 'self' 'nonce-n0nce'" }, body: html.replace('</head>', '<script nonce="n0nce">window.__first = 1</script></head>') })
  })
  const scripts = '<noscript><script>window.__noscript = 1</script></noscript>'
    + '<script nonce="n0nce">window.__nonced = 1</script><script>window.__bare = 1</script><script nonce="other">window.__other = 1</script>'
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = lists()
    await route.fulfill({ contentType: 'text/html', body: html.replace('</body>', `${scripts}</body>`) })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect.poll(() => page.evaluate(() => (window as any).__nonced)).toBe(1)
  expect(await page.evaluate(() => [(window as any).__first, (window as any).__noscript, (window as any).__bare, (window as any).__other])).toEqual([1, null, null, null].map((v) => v ?? undefined))
})

test('#904·8 review: an external script then an inline one that uses it run in order, once the old region is gone', async ({ page }) => {
  await page.route('**/__lib.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.__lib = 1' }))
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = lists()
    await route.fulfill({ contentType: 'text/html', body: html.replace('</body>', '<script src="/__lib.js"></script><script>window.__order = window.__lib; window.__h1s = document.querySelectorAll("h1").length</script></body>') })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect.poll(() => page.evaluate(() => (window as any).__h1s)).toBe(1) // the outgoing page's h1 is gone
  expect(await page.evaluate(() => (window as any).__order)).toBe(1) // the library had loaded
})

test('#1711 review: a nomodule script is skipped, not waited for, and a script\'s onload attribute still runs', async ({ page }) => {
  await page.route('**/__lib.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.__lib = 1' }))
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = lists()
    await route.fulfill({ contentType: 'text/html', body: html.replace('</body>', '<script nomodule src="/__legacy.js"></script><script src="/__lib.js" onload="window.__init = window.__lib"></script><script>window.__after = 1</script></body>') })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect.poll(() => page.evaluate(() => [(window as any).__init, (window as any).__after])).toEqual([1, 1])
})

test('#1711 review: a script inside a kept (data-cl-persist) element doesn\'t run again after a swap', async ({ page }) => {
  const kept = (html: string) => html.replace(/(data-cl-persist="theme"[^>]*>)/, '$1<script>window.__kept = (window.__kept || 0) + 1</script>')
  await page.route('**/guide/holes', async (route) => route.fulfill({ response: await route.fetch(), body: kept(await (await route.fetch()).text()) }))
  await page.route('**/guide/lists/index.frag.html', async (route) => route.fulfill({ contentType: 'text/html', body: kept(lists()) }))
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  expect(await page.evaluate(() => (window as any).__kept)).toBe(1)
  await page.evaluate(() => { (window as any).__ran = 0; (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click() })
  await expect(page.locator('h1')).toHaveText('Lists')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect(await page.evaluate(() => (window as any).__kept)).toBe(1)
})
