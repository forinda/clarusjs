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

test('#904·8 review: under a nonce policy a nonced body script runs; head scripts run before body ones, nonce checked', async ({ page }) => {
  await page.route('**/tour/1', async (route) => {
    const response = await route.fetch()
    const html = (await response.text()).replace('<head>', '<head><script nonce="n0nce">window.__shell = 1</script>')
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "script-src 'self' 'nonce-n0nce'" }, body: html })
  })
  await page.addInitScript(() => {
    const parse = DOMParser.prototype.parseFromString
    DOMParser.prototype.parseFromString = function (html: string, type: DOMParserSupportedType) {
      if (html.includes('eyebrow-step')) html = html.replace('</head>', '<script nonce="n0nce">window.__head = 1</script><script>window.__bareHead = 1</script></head>').replace('</body>', '<script nonce="n0nce">window.__body = window.__head</script><script>window.__bare = 1</script></body>')
      return parse.call(this, html, type)
    }
  })
  await page.goto('/tour/1')
  await expect.poll(() => page.evaluate(() => (window as any).__body)).toBe(1) // the head's ran first
  expect(await page.evaluate(() => [(window as any).__bare, (window as any).__bareHead])).toEqual([undefined, undefined])
})
