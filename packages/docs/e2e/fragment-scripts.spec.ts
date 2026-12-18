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
