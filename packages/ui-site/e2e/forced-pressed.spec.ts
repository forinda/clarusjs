// Forced colours drop fills, tints and box-shadows, so a pressed button (aria-pressed="true") would look like the
// others. Each pressed style keeps a system-colour cue there: a Highlight fill with HighlightText, with no Canvas
// backplate behind its text (forced-color-adjust: none), which would hide HighlightText; what's inside takes its colour.
import { expect, test } from '@playwright/test'

test.use({ contextOptions: { forcedColors: 'active' } })

const cases = [
  ['editor tool', '/components/editor', ".demo [data-part='tool']"],
  ['toggle item', '/components/toggle', ".demo :is([data-part='toggle'], [data-part='toggle-item'])"],
  ['chart range', '/components/chart-interactive', ".demo [data-part='chart-ranges'] button"],
  ['dashboard status filter', '/view/dashboard', '.dash-table-status button'],
  ['data table team filter', '/components/data-table', '.people-teams button'],
  ['calendar view switch', '/view/calendar-app', '.cal-views button'],
  ['aspect ratio switcher', '/components/aspect-ratio', '.ratios button'],
] as const

for (const [name, route, sel] of cases)
  test(`forced colours: a pressed ${name} is filled with Highlight, the others are not`, async ({ page }) => {
    await page.goto(route)
    await page.locator(sel).nth(1).waitFor()
    await page.evaluate((sel) => {
      const [a, b] = document.querySelectorAll(sel)
      a!.setAttribute('aria-pressed', 'true')
      b!.setAttribute('aria-pressed', 'false')
    }, sel)
    // Read the end state, after any transition the change started.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
    const [on, off, highlight, adjust, inner] = await page.locator(sel).first().evaluate((_, sel) => {
      const [a, b] = document.querySelectorAll(sel)
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.background = 'Highlight'
      const h = getComputedStyle(probe).backgroundColor
      probe.remove()
      const text = getComputedStyle(a!).color
      const inner = [...a!.querySelectorAll('*')].every((e) => getComputedStyle(e).color === text)
      return [getComputedStyle(a!).backgroundColor, getComputedStyle(b!).backgroundColor, h, getComputedStyle(a!).forcedColorAdjust, inner] as const
    }, sel)
    expect(on).toBe(highlight)
    expect(off).not.toBe(highlight)
    expect(adjust, 'no backplate behind the text').toBe('none')
    expect(inner, 'everything inside in HighlightText').toBe(true)
  })
