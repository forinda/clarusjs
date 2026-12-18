// #904·8: inline scripts in the swapped region run when a page arrives by a fragment swap, as on a load (an embed's
// script, a widget's setup); data scripts (JSON) stay data.
import { expect, test } from '@playwright/test'

test('#904·8: a fragment swap runs the new region\'s inline scripts once each, and leaves data scripts alone', async ({ page }) => {
  const scripts = '<script>window.__ran = (window.__ran || 0) + 1; document.body.dataset.ran = String(window.__ran)</script>'
    + '<script type="module">window.__mod = (window.__mod || 0) + 1</script>'
    + '<script type="application/json" id="data-x">{"a":1}</script>'
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = await (await route.fetch()).text()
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
    await route.fulfill({ contentType: 'text/html', body: html.replace('</head>', '<script nonce="n0nce">window.__first = 1</script></head>') })
  })
  const scripts = '<noscript><script>window.__noscript = 1</script></noscript>'
    + '<script nonce="n0nce">window.__nonced = 1</script><script>window.__bare = 1</script><script nonce="other">window.__other = 1</script>'
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = await (await route.fetch()).text()
    await route.fulfill({ contentType: 'text/html', body: html.replace('</body>', `${scripts}</body>`) })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect.poll(() => page.evaluate(() => (window as any).__nonced)).toBe(1)
  expect(await page.evaluate(() => [(window as any).__first, (window as any).__noscript, (window as any).__bare, (window as any).__other])).toEqual([1, null, null, null].map((v) => v ?? undefined))
})
