import { expect, test } from '@playwright/test'
import { axe, sitemapPaths } from './helpers.ts'

// Tagged @axe: about 45 s a test, so CI runs them in shards of their own (#891), apart from the rest of the suite.
// Every page, as a phone (light) and a desktop (dark) see it: no WCAG 2.2 AA or best-practice violation axe finds.
// (A full audit found the phone search button unnamed, small lesson segments, unfocusable scrolling tables and low
// contrast in dark mode, each only in one of these two.)
// In slices that run in parallel: all the pages in one test took 2–3.5 minutes and timed out under load. The page list
// comes from the built sitemap, so it is read when a test runs (the build comes after the tests are listed).
const AXE_SLICES = 8
// Slice i of n: every n-th page from the i-th, so slow pages (the long guides sit together) spread across the slices.
const axeSlice = (paths: string[], i: number) => paths.filter((_, n) => n % AXE_SLICES === i)

test('a11y: the axe slices together cover every page in the sitemap, once', { tag: '@axe' }, () => {
  const paths = sitemapPaths()
  expect(paths.length).toBeGreaterThan(50)
  expect(Array.from({ length: AXE_SLICES }, (_, i) => axeSlice(paths, i)).flat().sort()).toEqual([...paths].sort())
})

for (const [label, viewport, colorScheme] of [['phone, light', { width: 390, height: 800 }, 'light'], ['desktop, dark', { width: 1280, height: 900 }, 'dark']] as const) {
  for (let slice = 0; slice < AXE_SLICES; slice++) {
    test(`a11y: every page passes axe (${label}) [${slice + 1}/${AXE_SLICES}]`, { tag: '@axe' }, async ({ browser }) => {
      test.setTimeout(120_000)
      const paths = axeSlice(sitemapPaths(), slice)
      expect(paths.length).toBeGreaterThan(0)
      const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' })
      const page = await context.newPage()
      const failures: string[] = []
      for (const path of paths) {
        await page.goto(path)
        // No transitions: the reduced-motion rule makes every change a 0.01ms one, so a button leaving [disabled] when
        // its data arrives keeps its disabled colours for a frame, and axe measuring that frame fails contrast.
        await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' })
        const { violations } = await (await axe(page)).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
        for (const v of violations) failures.push(`${path} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
      }
      await context.close()
      expect(failures).toEqual([])
    })
  }
}
