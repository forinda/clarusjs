import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { expect, test } from '@playwright/test'

for (const [name, stylesheet] of [
  ['package', '../../ui/src/ui.css'],
  ['dialog CSS', '../src/registry/dialog.css'],
  ['sheet CSS', '../src/registry/sheet.css'],
  ['dialog Tailwind', '../src/registry/dialog.tw.css'],
  ['sheet Tailwind', '../src/registry/sheet.tw.css'],
] as const) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      await page.setContent(`
        <main style="height: 240vh">Scrollable page</main>
        <dialog id="styled" data-part="dialog" style="height: 160px; overflow: auto">
          <div style="height: 600px">Scrollable dialog</div>
          <dialog id="nested" data-part="dialog">Nested dialog</dialog>
        </dialog>
        <dialog id="foreign">Unstyled dialog</dialog>
      `)
      const path = resolve(import.meta.dirname, stylesheet)
      if (path.endsWith('.tw.css')) {
        const { compile } = await import('tailwindcss')
        const req = createRequire(import.meta.url)
        const loadStylesheet = async (id: string, base: string) => ({
          path: id, base, content: readFileSync(req.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id), 'utf8'),
        })
        const css = await compile(readFileSync(path, 'utf8'), { base: dirname(path), loadStylesheet })
        await page.addStyleTag({ content: css.build([]) })
      } else {
        await page.addStyleTag({ path })
      }
    })

    test('modal dialogs lock the page but not their own scroll, until the last modal closes', async ({ page }) => {
      const root = page.locator('html')
      const dialog = page.locator('#styled')
      await dialog.evaluate((el) => (el as HTMLDialogElement).showModal())
      await expect(root).toHaveCSS('overflow-y', 'hidden')

      const before = await page.evaluate(() => scrollY)
      await page.mouse.move(5, 20)
      await page.mouse.wheel(0, 400)

      const box = (await dialog.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, 400)
      await expect.poll(() => dialog.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
      expect(await page.evaluate(() => scrollY)).toBe(before)

      const nested = page.locator('#nested')
      await nested.evaluate((el) => (el as HTMLDialogElement).showModal())
      await nested.evaluate((el) => (el as HTMLDialogElement).close())
      await expect(root).toHaveCSS('overflow-y', 'hidden')
      await dialog.evaluate((el) => (el as HTMLDialogElement).close())
      await expect(root).toHaveCSS('overflow-y', 'visible')

      await page.mouse.move(5, 20)
      await page.mouse.wheel(0, 400)
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before)
    })

    test('non-modal and unstyled dialogs do not lock the page', async ({ page }) => {
      const root = page.locator('html')
      const dialog = page.locator('#styled')
      await dialog.evaluate((el) => (el as HTMLDialogElement).show())
      await expect(root).toHaveCSS('overflow-y', 'visible')
      await dialog.evaluate((el) => (el as HTMLDialogElement).close())
      await page.locator('#foreign').evaluate((el) => (el as HTMLDialogElement).showModal())
      await expect(root).toHaveCSS('overflow-y', 'visible')
    })
  })
}
