// #904·8 (the client router's side): inline scripts in a client route's body run when it is rendered, on its first
// load and on every client navigation, as on a server-rendered page; data scripts (JSON) stay data.
import { expect, test } from '@playwright/test'

test('#904·8: a client navigation runs the new body\'s inline scripts once each, and leaves data scripts alone', async ({ page }) => {
  // The page's HTML as the router renders it, with scripts in its body (a component writing an embed, say)
  await page.addInitScript(() => {
    const parse = DOMParser.prototype.parseFromString
    DOMParser.prototype.parseFromString = function (html: string, type: DOMParserSupportedType) {
      if (html.includes('eyebrow-step')) html = html.replace('</body>', '<script>window.__ran = (window.__ran || 0) + 1</script><noscript><script>window.__noscript = 1</script></noscript><script type="application/json" id="data-x">{"a":1}</script></body>')
      return parse.call(this, html, type)
    }
  })
  await page.goto('/tour/1')
  await expect(page.locator('h1')).toHaveText('A shell arrives')
  await expect.poll(() => page.evaluate(() => (window as { __ran?: number }).__ran)).toBe(1) // the first render
  await page.click('nav.tour a.next')
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect.poll(() => page.evaluate(() => (window as { __ran?: number }).__ran)).toBe(2)
  expect(await page.evaluate(() => JSON.parse(document.getElementById('data-x')!.textContent!))).toEqual({ a: 1 })
  expect(await page.evaluate(() => (window as { __noscript?: number }).__noscript)).toBeUndefined() // a load wouldn't run it
})
