// #1543: a guard that redirects a fragment navigation. The navigator doesn't follow the redirect: the page loads
// normally, unreported, and the browser follows the redirect once. Followed, a redirect to another origin (a sign-in
// provider) failed as a CORS error, reported as a failed navigation after a stray request to the provider; and one on
// this origin fetched its target for nothing.
import { expect, test, type Page } from '@playwright/test'

// A fragment navigation (a link clicked on a page the navigator has taken over), and the navigateerror messages it
// reports (through a binding: the page leaves right after).
async function follow(page: Page, href: string) {
  const errors: string[] = []
  await page.exposeFunction('__navError', (m: string) => errors.push(m))
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate((href) => {
    ;(globalThis as unknown as { navigation: EventTarget }).navigation.addEventListener('navigateerror', (e) => (window as unknown as { __navError(m: string): void }).__navError(String((e as ErrorEvent).message)))
    document.querySelector('main')!.append(Object.assign(document.createElement('a'), { href, id: 'go', textContent: 'go' }))
  }, href)
  await page.locator('#go').click()
  return errors
}

test('#1543 G1: a guard redirecting a fragment navigation to another origin loads the page normally, unreported; the provider gets only that load', async ({ page }) => {
  // The provider (auth.example.com doesn't resolve): what the browser tried to send it, so failed resolving its name.
  // Chromium also lists a manual redirect's target as a request, aborted before it is sent. Not page.route(): it never
  // sees a redirect's target.
  const provider: string[] = []
  page.on('requestfailed', (r) => { if (r.url().startsWith('https://auth.example.com/') && r.failure()?.errorText != 'net::ERR_ABORTED') provider.push(`${r.resourceType()} ${r.url()}`) })
  const landed = page.waitForEvent('requestfailed', (r) => r.url().startsWith('https://auth.example.com/') && r.resourceType() == 'document')
  const errors = await follow(page, '/demos/sign-in-elsewhere')
  await landed
  expect(provider).toEqual(['document https://auth.example.com/authorize?return_to=%2Fdemos%2Fsign-in-elsewhere']) // no stray fetch first
  expect(errors).toEqual([]) // no navigateerror
})

test('#1543 G2: a guard redirecting a fragment navigation on this origin loads the page normally, without fetching the target first', async ({ page }) => {
  // What the server answered (Chromium also lists a manual redirect's target as a request, aborted unsent).
  const answered: string[] = []
  page.on('response', (r) => answered.push(new URL(r.url()).pathname))
  const errors = await follow(page, '/members')
  await expect(page).toHaveURL(/\/guide\/auth\?next=%2Fmembers#islands-and-endpoints$/)
  await expect(page.locator('h1')).toHaveText('Auth and cookies')
  expect(answered.filter((p) => p.startsWith('/members'))).toEqual(['/members/index.frag.html', '/members'])
  expect(answered.filter((p) => p == '/guide/auth')).toHaveLength(1) // the redirect's target: only the page load's
  expect(errors).toEqual([])
})
