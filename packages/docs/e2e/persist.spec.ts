// #903 item 3: a data-cl-persist element never leaves the document during a fragment swap, so the browser keeps what
// only a connected element has: an iframe's loaded page, a dialog's modal state, focus (moveBefore; Chromium has it).
import { expect, test } from '@playwright/test'

test('#903: a fragment swap keeps a persisted iframe loaded, a modal dialog modal and its input focused', async ({ page }) => {
  // The next page's fragment has a spot for each kept element (the docs site swaps the whole body).
  const spots = '<iframe data-cl-persist="frame" srcdoc="new page\'s own"></iframe><dialog data-cl-persist="dlg"></dialog>'
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const html = await (await route.fetch()).text()
    await route.fulfill({ contentType: 'text/html', body: html.includes('</body>') ? html.replace('</body>', `${spots}</body>`) : html + spots })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => new Promise<void>((done) => {
    const w = window as unknown as { __loads: number; __win: Window | null; __same: boolean }
    w.__same = true
    w.__loads = 0
    const frame = document.createElement('iframe')
    frame.dataset.clPersist = 'frame'
    frame.srcdoc = 'kept'
    frame.onload = () => { w.__loads++; w.__win ??= frame.contentWindow; done() }
    const dialog = document.createElement('dialog')
    dialog.dataset.clPersist = 'dlg'
    dialog.innerHTML = '<input id="kept-input">'
    document.body.append(frame, dialog)
    dialog.showModal()
    document.getElementById('kept-input')!.focus()
  }))
  await expect(page.locator('dialog[data-cl-persist]')).toHaveJSProperty('open', true)
  // Where focus is once the new body is in (the browser resets focus when the navigation ends: navigate()'s focus: false
  // puts it back). The modal dialog makes the page inert: the link is followed as a click would be.
  await page.evaluate(() => {
    const w = window as unknown as { __focus?: string }
    new MutationObserver(() => { w.__focus ??= document.activeElement?.id || document.activeElement?.tagName }).observe(document.documentElement, { childList: true })
  })
  await page.evaluate(() => (document.querySelector('a[href="/guide/lists"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toHaveText('Lists')
  await page.waitForTimeout(300) // a reloaded iframe would have fired load again by now
  const state = await page.evaluate(() => {
    const w = window as unknown as { __loads: number; __win: Window | null; __same?: boolean; __focus?: string }
    const frame = document.querySelector<HTMLIFrameElement>('iframe[data-cl-persist="frame"]')!
    return {
      same: w.__same,
      frames: document.querySelectorAll('[data-cl-persist="frame"]').length,
      loads: w.__loads,
      sameWindow: frame.contentWindow === w.__win,
      text: frame.contentDocument?.body.textContent,
      modal: document.querySelector('dialog[data-cl-persist="dlg"]')!.matches(':modal'),
      focused: w.__focus,
    }
  })
  expect(state).toEqual({ same: true, frames: 1, loads: 1, sameWindow: true, text: 'kept', modal: true, focused: 'kept-input' })
})
