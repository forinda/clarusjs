import { expect, test, type Page } from '@playwright/test'

// navigate('#x', { scroll: false }) changes the #hash and stays where the visitor is (#1228). The navigation guide's
// query demo loads clarusjs/navigation; its chunk's exports are minified, so navigate() is found by its source.
async function navigateTo(page: Page, to: string, options: { scroll?: boolean }) {
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(async ([to, options]) => {
    const src = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/navigation-[\w-]+\.js$/.test(n))!
    const mod = (await import(src)) as Record<string, unknown>
    const navigate = Object.values(mod).find((f) => typeof f == 'function' && String(f).includes('__clStay')) as (to: string, o: object) => Promise<void>
    await navigate(to as string, options as object)
  }, [to, options] as const)
}

for (const api of [true, false]) {
  test(`navigate('#hash', { scroll: false }) keeps the scroll position${api ? '' : ' (without the Navigation API)'}`, async ({ page }) => {
    if (!api) await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }))
    await page.goto('/guide/navigation')
    // Under scroll-behavior: smooth too, where the browser's scroll to the #hash animates.
    await page.evaluate(() => (document.documentElement.style.scrollBehavior = 'smooth'))
    expect(await page.evaluate(() => scrollY)).toBe(0)
    await navigateTo(page, '#scroll', { scroll: false })
    await expect(page).toHaveURL(/#scroll$/)
    await page.waitForTimeout(300) // a smooth scroll would have moved by now
    expect(await page.evaluate(() => scrollY)).toBe(0)
    // Without scroll: false it scrolls to its target, as before.
    await navigateTo(page, '#history-state', { scroll: true })
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
  })
}
