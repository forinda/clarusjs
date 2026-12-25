import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Axe for a page, once its finite animations have ended (a fading-in element measured mid-fade fails contrast).
export const axe = async (page: Page) => {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline instanceof DocumentTimeline && a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  )
  return new AxeBuilder({ page })
}

// The built site's pages, from its sitemap. Read when a test runs: the build comes after the tests are listed.
export const sitemapPaths = () => [...readFileSync(new URL('../dist/client/sitemap.xml', import.meta.url), 'utf8').matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!)
