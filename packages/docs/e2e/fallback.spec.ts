// #904 item 4: from a fragment page, a link to a page with no fragment to swap in (a file, a missing page, a client
// route, a guard's redirect) loads that page normally, and isn't reported as a failed navigation.
import { expect, test } from '@playwright/test'

for (const [to, landed, heading] of [
  ['/robots.txt', /\/robots\.txt$/, null],
  ['/nope', /\/nope$/, 'Page not found'],
  ['/tour/1', /\/tour\/1$/, 'A shell arrives'],
  ['/members', /\/guide\/auth\?next=%2Fmembers#islands-and-endpoints$/, 'Auth and cookies'],
] as const) {
  test(`#904: a link to ${to} from a fragment page loads it normally, with no navigateerror`, async ({ page }) => {
    await page.goto('/guide/holes')
    await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
    // Noted across the load that follows: a navigateerror before it would be in sessionStorage.
    await page.evaluate(() => {
      sessionStorage.removeItem('errors')
      ;(globalThis as unknown as { navigation: EventTarget }).navigation.addEventListener('navigateerror', (e) => {
        sessionStorage.setItem('errors', (sessionStorage.getItem('errors') ?? '') + String((e as ErrorEvent).message) + ';')
      })
    })
    await page.evaluate((href) => {
      const a = document.createElement('a')
      a.href = href
      document.body.append(a)
      a.click()
    }, to)
    await expect(page).toHaveURL(landed)
    if (heading) await expect(page.locator('h1')).toContainText(heading)
    else await expect(page.locator('body')).toContainText('User-agent')
    expect(await page.evaluate(() => sessionStorage.getItem('errors'))).toBeNull()
  })
}

// #1493: the client router does the same: a client route whose data the server answers with an error (here a step
// that doesn't exist) loads normally, the site's 404 page, with no navigateerror.
test('#1493: a client-route link to a missing page loads it normally, with no navigateerror', async ({ page }) => {
  await page.goto('/tour/1')
  await expect(page.locator('h1')).toContainText('A shell arrives')
  await page.evaluate(() => {
    sessionStorage.removeItem('errors')
    ;(globalThis as unknown as { navigation: EventTarget }).navigation.addEventListener('navigateerror', (e) => {
      sessionStorage.setItem('errors', (sessionStorage.getItem('errors') ?? '') + String((e as ErrorEvent).message) + ';')
    })
  })
  const data = page.waitForResponse('**/tour/99/__data.json') // the router tried it first
  await page.evaluate(() => {
    const a = document.createElement('a')
    a.href = '/tour/99'
    document.body.append(a)
    a.click()
  })
  expect((await data).status()).toBe(404)
  await expect(page).toHaveURL(/\/tour\/99$/)
  await expect(page.locator('h1')).toContainText('Page not found')
  expect(await page.evaluate(() => sessionStorage.getItem('errors'))).toBeNull()
})

// #1496: a client route whose data request is redirected (a guard, or a host rule, sending the visitor elsewhere) loads
// normally, so the browser follows the redirect: never this route's page rendered with the target's data. Here step 2
// and its data are redirected to step 3.
test('#1496: a client-route link whose data is redirected loads the target page, with no navigateerror', async ({ page }) => {
  await page.route('**/tour/2', (route) => route.fulfill({ status: 302, headers: { location: '/tour/3' } }))
  await page.route('**/tour/2/__data.json', (route) => route.fulfill({ status: 302, headers: { location: '/tour/3/__data.json' } }))
  await page.goto('/tour/1')
  await expect(page.locator('h1')).toContainText('A shell arrives')
  await page.evaluate(() => {
    sessionStorage.removeItem('errors')
    ;(globalThis as unknown as { navigation: EventTarget }).navigation.addEventListener('navigateerror', (e) => {
      sessionStorage.setItem('errors', (sessionStorage.getItem('errors') ?? '') + String((e as ErrorEvent).message) + ';')
    })
  })
  const data = page.waitForResponse('**/tour/3/__data.json') // the router followed the data's redirect first
  await page.locator('nav.tour a.next').click()
  await data
  await expect(page).toHaveURL(/\/tour\/3$/)
  await expect(page.locator('h1')).toContainText('No reload')
  await expect(page.locator('.eyebrow-step')).toContainText('Step 3')
  expect(await page.evaluate(() => sessionStorage.getItem('errors'))).toBeNull()
})
