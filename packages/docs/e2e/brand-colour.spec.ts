// #915·2: a site brands both modes with one plain :root rule. The theme's tokens are in a layer, so the site's rule
// wins in light and dark alike, and light-dark() picks a value per mode from the color-scheme the theme sets.
import { expect, test } from '@playwright/test'

test('#915·2: :root { --accent: light-dark(a, b) } brands light and dark, the toggle and the system setting alike', async ({ page }) => {
  await page.goto('/guide/islands')
  await page.addStyleTag({ content: ':root { --accent: light-dark(rgb(124, 58, 237), rgb(167, 139, 250)) }' })
  const link = page.locator('.td-content p a').first()
  const set = (theme: string | null) => page.evaluate((t) => (t ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme')), theme)
  await set('light')
  await expect(link).toHaveCSS('color', 'rgb(124, 58, 237)')
  await set('dark')
  await expect(link).toHaveCSS('color', 'rgb(167, 139, 250)')
  // No choice saved: the system's setting
  await set(null)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(link).toHaveCSS('color', 'rgb(167, 139, 250)')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(link).toHaveCSS('color', 'rgb(124, 58, 237)')
})
