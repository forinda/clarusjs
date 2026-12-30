// #243: the playground (/repl) and its sandboxed preview frame.
import { expect, test } from '@playwright/test'

test('a sandboxed srcdoc frame runs an inline module and imports a blob (what the preview is built on)', async ({ page }) => {
  await page.setContent('<p>parent</p>')
  const got = await page.evaluate(() => new Promise((resolve, reject) => {
    addEventListener('message', (e) => resolve(e.data))
    setTimeout(() => reject(new Error('no message from the frame')), 5000)
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.srcdoc = `<!doctype html><script type="module">
      const url = URL.createObjectURL(new Blob(['export const one = 1'], { type: 'text/javascript' }))
      const { one } = await import(url)
      let storage = 'blocked'
      try { localStorage.getItem('x'); storage = 'open' } catch {}
      parent.postMessage({ one, origin: location.origin, storage }, '*')
    <\/script>`
    document.body.append(frame)
  }))
  expect(got).toEqual({ one: 1, origin: 'null', storage: 'blocked' })
})

// The preview frame on its own: the runtime bundled as the docs build bundles it, components compiled as the page does.
import { compile } from 'clarusjs/compiler'
import { bundleReplRuntime } from '../src/repl/bundle.ts'
import { prepare } from '../src/repl/prepare.ts'
import { frameDoc } from '../src/repl/frame.ts'

const counter = '<script>\nlet n = state(0)\n</script>\n<button (click)="n++">Clicked {{ n }}</button>\n@if (n > 1) {<p class="big">big</p>}\n'
const thrower = '<script>\nthrow new Error("boom in the script")\n</script>\n<p>x</p>\n'
// What the page posts: compiled as the playground compiles it (a page), then prepared (imports rewritten, loops guarded).
const both = (source: string) => ({
  server: prepare(compile(source, { file: 'src/pages/App.tscl', target: 'server', clientUrl: '/app.js' }).code),
  client: compile(source, { file: 'src/pages/App.tscl', target: 'client' }).stateful ? prepare(compile(source, { file: 'src/pages/App.tscl', target: 'client' }).code) : null,
})

test.describe('the preview frame', () => {
  let runtime = ''
  test.beforeAll(async () => { runtime = await bundleReplRuntime() })

  /** A page holding the frame; post(code) resolves with the frame's reply. */
  const open = async (page: import('@playwright/test').Page) => {
    await page.setContent('<p>parent</p>')
    await page.evaluate((doc) => {
      const frame = document.createElement('iframe')
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.srcdoc = doc
      document.body.append(frame)
      return new Promise((r) => frame.addEventListener('load', r))
    }, frameDoc(runtime))
    return (message: object) => page.evaluate((m) => new Promise((resolve) => {
      addEventListener('message', function on(e) { if (e.data?.id === (m as { id: number }).id) { removeEventListener('message', on); resolve(e.data) } })
      document.querySelector('iframe')!.contentWindow!.postMessage(m, '*')
    }), message)
  }

  test('renders posted code and attaches its island', async ({ page }) => {
    const post = await open(page)
    expect(await post({ id: 1, ...both(counter) })).toMatchObject({ id: 1, ok: true })
    const frame = page.frameLocator('iframe')
    await expect(frame.locator('button')).toHaveText('Clicked 0')
    await frame.locator('button').click()
    await frame.locator('button').click()
    await expect(frame.locator('button')).toHaveText('Clicked 2')
    await expect(frame.locator('.big')).toHaveText('big')
    // One run per frame (the page makes a fresh frame for the next): a second post is ignored.
    await page.evaluate((m) => document.querySelector('iframe')!.contentWindow!.postMessage(m, '*'), { id: 2, ...both(counter.replace('Clicked', 'Pressed')) })
    await page.waitForTimeout(300)
    await expect(frame.locator('button')).toHaveText('Clicked 2')
  })

  test('ignores code posted by any window but its parent', async ({ page }) => {
    const post = await open(page)
    expect(await post({ id: 1, ...both(counter) })).toMatchObject({ id: 1, ok: true })
    // A sibling frame (as the visitor's own code could be) posts other code to the preview.
    await page.evaluate((evil) => {
      const other = document.createElement('iframe')
      other.setAttribute('sandbox', 'allow-scripts')
      other.srcdoc = `<script>parent.frames[0].postMessage(${JSON.stringify(evil)}, '*')<\/script>`
      document.body.append(other)
    }, { id: 2, ...both('<p id="evil">replaced</p>') })
    await page.waitForTimeout(500)
    await expect(page.frameLocator('iframe').first().locator('#evil')).toHaveCount(0)
    await expect(page.frameLocator('iframe').first().locator('button')).toHaveText('Clicked 0')
  })

  test('reports an error thrown while rendering, and shows it', async ({ page }) => {
    const post = await open(page)
    const reply = await post({ id: 7, ...both(thrower) }) as { id: number; error?: string }
    expect(reply.id).toBe(7)
    expect(reply.error).toContain('boom in the script')
    await expect(page.frameLocator('iframe').locator('#out')).toContainText('boom in the script')
  })
})

// The page.
test.describe('/repl', () => {
  // The editor (CodeMirror, #1386), and the source it keeps in the page's textarea (the editor before it loads).
  const code = (page: import('@playwright/test').Page) => page.locator('#repl-file-app .cm-content')
  const source = (page: import('@playwright/test').Page) => page.locator('#repl-code')
  // The frame on screen (a run still rendering waits in a hidden one).
  const preview = (page: import('@playwright/test').Page) => page.frameLocator('#repl-preview iframe:not([hidden])')
  // Through CodeMirror's own keymap: its select-all is synchronous (fill's DOM selection reaches it a moment later, so
  // under load the text could land at the old cursor).
  const type = async (page: import('@playwright/test').Page, text: string) => {
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+a')
    if (text) await page.keyboard.insertText(text)
    else await page.keyboard.press('Delete')
    await expect(page.locator('#repl-code')).toHaveValue(text) // the editor holds exactly this
  }
  /** Open the playground and wait until it's attached (its compiler chunk is large; under load that takes a while). */
  const open = async (page: import('@playwright/test').Page, url = '/repl') => {
    await page.goto(url)
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
  }

  test('an app layout like other playgrounds: the full width, no sidebar, the panes filling the window', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await expect(page.locator('#td_sidebar')).toHaveCount(0)
    const box = await page.locator('.repl-panes').boundingBox()
    expect(box!.width).toBeGreaterThan(1400)
    expect(box!.y + box!.height).toBeGreaterThan(880) // down to the bottom of the window
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900) // no page scroll
  })

  test('line numbers follow the code', async ({ page }) => {
    await open(page)
    await type(page, 'a\nb\nc\n')
    await expect(page.locator('.repl-editor .cm-line')).toHaveCount(4)
    await expect(page.locator('.repl-editor .cm-lineNumbers .cm-gutterElement').last()).toHaveText('4')
  })

  test('the divider resizes the panes, by mouse and by keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const divider = page.getByRole('separator', { name: 'Resize the editor and the output' })
    const width = () => page.locator('.repl-editor-pane').evaluate((e) => e.getBoundingClientRect().width)
    const before = await width()
    const at = (await divider.boundingBox())!
    await page.mouse.move(at.x + at.width / 2, at.y + 100)
    await page.mouse.down()
    await page.mouse.move(at.x - 300, at.y + 100, { steps: 5 })
    await page.mouse.up()
    expect(await width()).toBeLessThan(before - 200)
    const dragged = await width()
    await divider.focus()
    await page.keyboard.press('ArrowRight')
    expect(await width()).toBeGreaterThan(dragged)
    await expect(divider).toHaveAttribute('aria-valuenow', /\d+/)
  })

  test('#1389: on a phone the code and the output are two tabs, one shown at a time', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const tabs = page.getByRole('tablist', { name: 'Show' })
    await expect(tabs.getByRole('tab')).toHaveText(['Code', 'Output'])
    await expect(tabs.getByRole('tab', { name: 'Code' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.repl-editor-pane')).toBeVisible()
    await expect(page.locator('.repl-output')).toBeHidden()
    await tabs.getByRole('tab', { name: 'Output' }).click()
    await expect(page.locator('.repl-output')).toBeVisible()
    await expect(page.locator('.repl-editor-pane')).toBeHidden()
    await expect(preview(page).locator('button')).toBeVisible()
    await expect(page.getByLabel('Preview width')).toBeHidden() // a phone's preview is a phone's width already
    const debugTab = page.getByRole('tab', { name: 'Debug' })
    expect(await debugTab.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true) // its name isn't cut
    await tabs.getByRole('tab', { name: 'Output' }).focus()
    // Arrows move between them, as tabs do
    await page.keyboard.press('ArrowLeft')
    await expect(tabs.getByRole('tab', { name: 'Code' })).toBeFocused()
    await expect(page.locator('.repl-editor-pane')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    // On a wide screen there are no such tabs: both panes show
    await page.setViewportSize({ width: 1400, height: 800 })
    await expect(tabs).toBeHidden()
    await expect(page.locator('.repl-output')).toBeVisible()
    await expect(page.locator('.repl-editor-pane')).toBeVisible()
  })

  test('#1389: layouts (side by side, stacked, preview only) and preview widths, remembered', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 })
    await open(page)
    const editor = page.locator('.repl-editor-pane')
    const output = page.locator('.repl-output')
    await page.getByRole('button', { name: 'Editor settings' }).click()
    const layout = page.getByLabel('Layout')
    await layout.selectOption('stacked')
    let e = (await editor.boundingBox())!
    let o = (await output.boundingBox())!
    expect(o.y).toBeGreaterThanOrEqual(e.y + e.height - 1) // one above the other
    expect(Math.abs(o.width - e.width)).toBeLessThan(2)
    await layout.selectOption('preview')
    await expect(editor).toBeHidden()
    o = (await output.boundingBox())!
    expect(o.width).toBeGreaterThan(1300)
    await layout.selectOption('side')
    e = (await editor.boundingBox())!
    o = (await output.boundingBox())!
    expect(o.x).toBeGreaterThan(e.x + e.width - 1) // side by side
    await layout.selectOption('preview')
    await page.keyboard.press('Escape')
    // Preview width: the frame is a phone's width
    const width = page.getByLabel('Preview width')
    await width.selectOption('390')
    await expect.poll(async () => Math.round((await page.locator('#repl-preview iframe:not([hidden])').boundingBox())!.width)).toBe(390)
    await width.selectOption('full')
    await expect.poll(async () => (await page.locator('#repl-preview iframe:not([hidden])').boundingBox())!.width).toBeGreaterThan(1000)
    await width.selectOption('768')
    // Remembered
    await page.reload()
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
    await expect(editor).toBeHidden()
    await expect(page.getByLabel('Preview width')).toHaveValue('768')
  })

  test('on a phone the toolbar is one row of 44px targets, and the editor\'s text is 16px (no zoom on focus)', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 700 })
      await open(page)
      const select = (await page.getByLabel('Example').boundingBox())!
      const share = (await page.getByRole('button', { name: 'Share' }).boundingBox())!
      expect(Math.abs(select.y - share.y), `${width}px`).toBeLessThan(2) // the same row
      expect(select.width, `${width}px`).toBeGreaterThan(100) // room for an example's name
      for (const box of [select, share]) expect(box.height).toBeGreaterThanOrEqual(44)
      expect((await page.getByRole('tab', { name: 'Code' }).boundingBox())!.height).toBeGreaterThanOrEqual(44) // #1389
      await page.getByRole('tab', { name: 'Output' }).click()
      expect((await page.getByRole('tab', { name: 'Preview' }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect((await page.getByRole('button', { name: /^Console/ }).boundingBox())!.height).toBeGreaterThanOrEqual(44) // #1389
      await page.getByRole('tab', { name: 'Debug' }).click() // and Debug's own tabs
      for (const name of ['Client', 'HTML', 'Server']) expect((await page.getByRole('tab', { name }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44)
      await page.getByRole('tab', { name: 'Preview' }).click()
      await page.getByRole('tab', { name: 'Code' }).click()
      expect(await code(page).evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  })

  test('the Todo list example adds an item: a form in the preview submits to its handler', async ({ page }) => {
    await open(page)
    await page.getByLabel('Example').selectOption('Todo list')
    await expect(preview(page).locator('li')).toHaveCount(2)
    await preview(page).getByLabel('New item').fill('Milk')
    await preview(page).getByRole('button', { name: 'Add' }).click()
    await expect(preview(page).locator('li')).toHaveCount(3)
    await expect(preview(page).locator('li').last()).toContainText('Milk')
    await preview(page).getByLabel('New item').press('Enter') // empty: nothing added
    await expect(preview(page).locator('li')).toHaveCount(3)
  })

  test("a form without preventDefault doesn't take the preview away", async ({ page }) => {
    await open(page)
    await type(page, '<script>\n  let n = state(0)\n</script>\n<form (submit)="n++"><button>Go</button></form>\n<p>{{ n }}</p>\n')
    await preview(page).getByRole('button', { name: 'Go' }).click()
    await expect(preview(page).locator('p')).toHaveText('1')
  })

  test("a component's <style> applies in the preview", async ({ page }) => {
    await open(page)
    // Scoped rules apply inside the component's top-level elements (a top-level one is styled with :scope).
    await type(page, '<div><p class="big">Hi</p></div>\n<style scoped>\n  .big { font-size: 40px; }\n</style>\n')
    await expect(preview(page).locator('.big')).toHaveCSS('font-size', '40px')
  })

  test('the Checkout example: steps, the schema\'s errors on their fields, a summary on submit, and the order placed', async ({ page }) => {
    await open(page)
    await page.getByLabel('Example').selectOption('Checkout')
    const frame = preview(page)
    // Step 1, shipping: Next checks this step only, and stays with the field's error shown.
    await expect(frame.getByRole('heading', { name: 'Shipping' })).toBeVisible()
    await frame.getByRole('button', { name: 'Next' }).click()
    await expect(frame.getByLabel('Full name')).toBeFocused()
    await frame.getByLabel('Full name').fill('Ada Lovelace')
    await frame.getByLabel('Email').fill('ada@example.com')
    await frame.getByLabel('Postal code').fill('12')
    await frame.getByRole('button', { name: 'Next' }).click()
    await expect(frame.locator('[data-cl-message]', { hasText: 'A postal code has 5 digits.' })).toBeVisible() // the schema's message, on its field (also said in the page's status region, #1755)
    await frame.getByLabel('Postal code').fill('12345')
    await frame.getByRole('button', { name: 'Next' }).click()
    // Step 2, payment: the card number fails the schema's checksum, the expiry is in the past.
    await expect(frame.getByRole('heading', { name: 'Payment' })).toBeVisible()
    await frame.getByLabel('Card number').fill('4242 4242 4242 4241')
    await frame.getByLabel('Expiry (MM/YY)').fill('01/20')
    await frame.getByRole('button', { name: 'Next' }).click()
    await expect(frame.locator('[data-cl-message]', { hasText: "That card number isn't valid." })).toBeVisible()
    await expect(frame.locator('[data-cl-message]', { hasText: 'That card has expired.' })).toBeVisible()
    await frame.getByLabel('Card number').fill('4242 4242 4242 4242')
    await frame.getByLabel('Expiry (MM/YY)').fill('12/39')
    await frame.getByRole('button', { name: 'Next' }).click()
    // Step 3, review: what was entered, and the order placed.
    await expect(frame.getByRole('heading', { name: 'Review' })).toBeVisible()
    await expect(frame.getByText('Ada Lovelace, 12345')).toBeVisible()
    await expect(frame.getByText('•••• 4242')).toBeVisible()
    await frame.getByRole('button', { name: 'Place order' }).click()
    await expect(frame.locator('[role=status]:not([data-cl-live])')).toContainText('Thanks, Ada! Your order is placed.') // not the engine's own region (#1755)
  })

  test('the Combobox example is the site\'s combobox file: search and pick in the preview', async ({ page }) => {
    await open(page)
    await page.getByLabel('Example').selectOption('Combobox')
    const frame = preview(page)
    const input = frame.getByRole('combobox', { name: 'Fruit' })
    await input.fill('ap')
    await expect(frame.getByRole('option')).toHaveText(['Apple', 'Apricot', 'Grape'])
    await input.press('Enter')
    await expect(input).toHaveValue('Apple')
  })

  test('the Attributes example: toggles, objects, a style property and a spread, all following state', async ({ page }) => {
    await open(page)
    await page.getByLabel('Example').selectOption('Attributes')
    const frame = preview(page)
    const card = frame.locator('.card')
    const classes = () => card.evaluate((el) => [...el.classList].filter((c) => !c.startsWith('cl-c-')).join(' '))
    await expect.poll(classes).toBe('card')
    await expect(card).toHaveAttribute('style', '--hue: 200;')
    await expect(card).toHaveAttribute('aria-pressed', 'false')
    await frame.getByRole('button', { name: 'Select' }).click()
    await expect.poll(classes).toBe('card selected')
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await frame.getByLabel('Big').check()
    await expect.poll(classes).toBe('card big selected') // written, the [class] object, then the toggle
    await expect(frame.locator('.title')).toHaveAttribute('style', /font-size: 1\.5em;/)
    await frame.getByLabel('Hue').fill('20')
    await expect(card).toHaveAttribute('style', '--hue: 20;')
    // A link from data: the javascript: URL never reaches the page.
    await expect(frame.locator('.unsafe')).toHaveAttribute('href', 'about:invalid#unsafe')
  })

  test('opens with the first starter running', async ({ page }) => {
    await open(page)
    await expect(page).toHaveTitle(/Playground/)
    await expect(preview(page).locator('button')).toBeVisible()
  })

  test('type a component: the preview shows it, its button works', async ({ page }) => {
    await open(page)
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    await preview(page).locator('button').click()
    await expect(preview(page).locator('button')).toHaveText('Clicked 1')
    // The editor highlights the source, clarusjs's blocks too.
    await expect(code(page)).toContainText('let n = state(0)')
    await expect(page.locator('.repl-editor .cm-tscl-block').first()).toHaveText('@if')
  })

  test('a syntax error shows line:col and keeps the last preview', async ({ page }) => {
    await open(page)
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    await type(page, counter + '<p>\n')
    await expect(page.locator('.repl-errors')).toContainText(/\d+:\d+ /)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    await type(page, counter)
    await expect(page.locator('.repl-errors')).toHaveCount(0)
  })

  test('typing fast: the preview matches the last source', async ({ page }) => {
    await open(page)
    for (let i = 1; i <= 10; i++) await type(page, counter.replace('Clicked', `Version ${i}`))
    await expect(preview(page).locator('button')).toHaveText('Version 10 0')
  })

  test('a script that throws: the error shows; the next good edit recovers', async ({ page }) => {
    await open(page)
    await type(page, thrower)
    await expect(page.locator('.repl-errors')).toContainText('boom in the script')
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    await expect(page.locator('.repl-errors')).toHaveCount(0)
  })

  test('#1385: Share opens the device\'s share sheet with the link, within the click (as Safari and Android require)', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { shared: unknown[]; inClick: boolean[] }
      w.shared = []
      w.inClick = []
      // A real share sheet is refused once the click's dispatch has ended (an await before the call): record whether it's
      // still on.
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: unknown) => { w.inClick.push(window.event?.type === 'click'); w.shared.push(data) } })
    })
    await open(page)
    // Straight after an edit, too
    await code(page).press('ControlOrMeta+End')
    await code(page).pressSequentially(' ')
    await page.getByRole('button', { name: 'Share' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { inClick: boolean[] }).inClick)).toEqual([true])
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1)
    expect(page.url()).toContain('#') // the code, in the link
    expect(await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)).toEqual([{ title: 'clarusjs playground', url: page.url() }])
    await expect(page.locator('.repl-status')).toHaveText('Shared. The link to this code is in the address bar.')
  })

  test('Share cancelled in the share sheet says nothing went wrong; without a share sheet, the link is copied', async ({ page, context }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('cancelled', 'AbortError') } }))
    await open(page)
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.locator('.repl-status')).toHaveText('The link to this code is in the address bar.')

    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const plain = await context.newPage()
    await plain.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }))
    await open(plain)
    await plain.getByRole('button', { name: 'Share' }).click()
    await expect(plain.locator('.repl-status')).toHaveText('Link copied. It is in the address bar too.')
    expect(await plain.evaluate(() => navigator.clipboard.readText())).toBe(plain.url())
  })

  test('a share link shows its code but runs it only when the visitor chooses', async ({ page }) => {
    await open(page)
    const marker = '<p id="marker">shared ran</p>\n'
    await type(page, marker)
    await expect(preview(page).locator('#marker')).toHaveText('shared ran')
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.locator('.repl-status')).toContainText(/link/i)
    const url = page.url()
    await page.goto('/')
    await open(page, url)
    await expect(source(page)).toHaveValue(marker)
    await expect(page.locator('.repl-held')).toContainText('This is shared code. Read it, then run it.')
    const run = page.getByRole('button', { name: 'Run the shared code' })
    await expect(run).toBeVisible()
    await expect(page.locator('#repl-preview iframe')).toHaveCount(0) // nothing compiled or rendered
    await run.press('Enter') // the keyboard works too
    await expect(preview(page).locator('#marker')).toHaveText('shared ran')
    await expect(run).toHaveCount(0)
    // Editing a held share counts as the visitor's own code: it runs.
    await page.goto('/')
    await open(page, url)
    await expect(page.locator('.repl-held')).toBeVisible()
    await type(page, marker.replace('shared ran', 'edited'))
    await expect(preview(page).locator('#marker')).toHaveText('edited')
    await expect(page.locator('.repl-held')).toHaveCount(0)
  })

  test('without a share link, typed code still runs live', async ({ page }) => {
    await open(page)
    await expect(page.locator('.repl-held')).toHaveCount(0)
    await type(page, '<p id="live">typed</p>\n')
    await expect(preview(page).locator('#live')).toHaveText('typed')
  })

  test("the preview can't read the site's storage", async ({ page }) => {
    await open(page)
    await page.evaluate(() => localStorage.setItem('secret', 'site data'))
    await type(page, "<script>\nlet v = state('')\ntry { v = String(localStorage.getItem('secret')) } catch { v = 'blocked' }\n</script>\n<p id=\"v\">{{ v }}</p>\n")
    await expect(preview(page).locator('#v')).toHaveText('blocked')
  })

  test('a share link reopens the code; a broken hash opens the first starter', async ({ page }) => {
    await open(page)
    await type(page, counter.replace('Clicked', 'Shared'))
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.locator('.repl-status')).toContainText(/link/i)
    const url = page.url()
    expect(url).toMatch(/#[A-Za-z0-9_-]+$/)
    await page.goto('/')
    await open(page, url)
    await expect(source(page)).toHaveValue(counter.replace('Clicked', 'Shared'))
    await page.getByRole('button', { name: 'Run the shared code' }).click()
    await expect(preview(page).locator('button')).toHaveText('Shared 0')
    await open(page, '/repl#not-a-valid-share-link')
    await expect(preview(page).locator('button')).toBeVisible()
    await expect(page.locator('.repl-errors')).toHaveCount(0)
  })

  test('the caret and the borders are visible', async ({ page }) => {
    await open(page)
    await expect(preview(page).locator('button')).toBeVisible()
    await code(page).focus()
    await expect(page.locator('.repl-editor .cm-cursor').first()).toBeAttached()
    const look = await page.evaluate(() => {
      const caret = getComputedStyle(document.querySelector('.repl-editor .cm-cursor')!)
      const editor = getComputedStyle(document.querySelector('.repl-editor')!)
      const frame = getComputedStyle(document.querySelector('#repl-preview iframe:not([hidden])')!)
      return { caret: caret.borderLeftColor, width: caret.borderLeftWidth, editor: editor.borderTopWidth, frame: frame.borderTopWidth }
    })
    expect(look.caret).not.toBe('rgba(0, 0, 0, 0)')
    expect(look.width).not.toBe('0px')
    expect(look.editor).not.toBe('0px')
    expect(look.frame).not.toBe('0px')
  })

  test('an endless loop is stopped with a message; the page stays usable', async ({ page }) => {
    await open(page)
    await type(page, '<script>\nlet n = state(0)\nwhile (true) { n++ }\n</script>\n<p>{{ n }}</p>\n')
    await expect(page.locator('.repl-errors')).toContainText('a loop ran for more than 1 second', { timeout: 10_000 })
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
  })

  test("edits don't pile up: one preview frame, and an old run's timers stop with it", async ({ page }) => {
    await open(page)
    const ticking = (label: string) => `<script>\nlet shown = state(0)\nsetInterval(() => { globalThis.n = (globalThis.n ?? 0) + 1; shown = globalThis.n }, 50)\n</script>\n<p id="t">${label} {{ shown }}</p>\n`
    for (let i = 1; i <= 6; i++) {
      await type(page, ticking(`run ${i}`))
      await expect(preview(page).locator('#t')).toContainText(`run ${i}`)
    }
    await expect(page.locator('#repl-preview iframe')).toHaveCount(1) // no frame left behind
    const read = async () => Number((await preview(page).locator('#t').textContent())!.split(' ').pop())
    const a = await read()
    await page.waitForTimeout(1000)
    expect((await read()) - a).toBeLessThan(60) // this run's own interval(s) only, not every earlier run's
  })

  test('an error thrown later, by an event handler, shows too', async ({ page }) => {
    await open(page)
    await type(page, '<script>\nfunction boom() { throw new Error("thrown on click") }\nlet n = state(0)\n</script>\n<button (click)="boom()">go {{ n }}</button>\n')
    await expect(preview(page).locator('button')).toHaveText('go 0') // this run's preview, not the example's
    await preview(page).locator('button').click()
    await expect(page.locator('.repl-errors')).toContainText('thrown on click')
  })

  test('errors are announced politely (a live region), not as alerts', async ({ page }) => {
    await open(page)
    await type(page, counter + '<p>\n')
    await expect(page.locator('[aria-live="polite"] .repl-errors')).toBeVisible()
    await expect(page.locator('[role="alert"]')).toHaveCount(0)
  })

  test('keyboard: Tab indents, Esc then Tab leaves the editor', async ({ page }) => {
    await open(page)
    await type(page, '')
    await code(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.type('x')
    await expect(source(page)).toHaveValue('  x')
    await type(page, '')
    await code(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ControlOrMeta+z') // the indent is undone (not the edit before it)
    await expect(source(page)).toHaveValue('')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    await expect(code(page)).not.toBeFocused()
  })

  test('#1386: a compile error is marked on its line in the editor, with a gutter marker, and goes when fixed', async ({ page }) => {
    await open(page)
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    await type(page, counter + '<p>\n')
    await expect(page.locator('.repl-errors')).toContainText(/\d+:\d+ /)
    const where = (await page.locator('.repl-errors li').first().textContent())!.match(/^(\d+):/)![1]
    const mark = page.locator('.repl-editor .cm-lintRange-error')
    await expect(mark).toHaveCount(1)
    // On the line the error names
    const line = await mark.evaluate((el) => [...el.closest('.cm-content')!.querySelectorAll('.cm-line')].indexOf(el.closest('.cm-line')!) + 1)
    expect(String(line)).toBe(where)
    await expect(page.locator('.repl-editor .cm-lint-marker-error')).toHaveCount(1)
    await type(page, counter)
    await expect(mark).toHaveCount(0)
    await expect(page.locator('.repl-editor .cm-lint-marker-error')).toHaveCount(0)
  })

  test('the compiler\'s warnings and the lint rules\' findings are marked in the editor, as clarusjs check reports them', async ({ page }) => {
    await open(page)
    // img-alt (a lint rule) on line 1, and a scoped rule that starts outside the component (a compile warning) on line 4
    await type(page, '<img src="/logo.svg" />\n<p class="note">Hi</p>\n<style scoped>\n  html.dark .note { color: red; }\n</style>\n')
    const marks = page.locator('.repl-editor .cm-lintRange-warning')
    await expect(marks).toHaveCount(2)
    const lines = await marks.evaluateAll((els) => els.map((el) => [...el.closest('.cm-content')!.querySelectorAll('.cm-line')].indexOf(el.closest('.cm-line')!) + 1))
    expect(lines).toEqual([1, 4])
    await expect(page.locator('.repl-editor .cm-lint-marker-warning')).toHaveCount(2)
    // The preview still runs: a warning isn't an error.
    await expect(preview(page).locator('p')).toHaveText('Hi')
    await marks.first().hover()
    await expect(page.locator('.cm-tooltip-lint')).toContainText('<img> without alt')
    await expect(page.locator('.cm-tooltip-lint')).toContainText('img-alt')
    // Fixed: the marks go.
    await type(page, '<img src="/logo.svg" alt="" />\n<p class="note">Hi</p>\n')
    await expect(marks).toHaveCount(0)
  })

  test('#1386: the editor closes brackets and tags, matches brackets, and undoes an example load', async ({ page }) => {
    await open(page)
    await type(page, '')
    await code(page).focus()
    await page.keyboard.type('{{ n')
    await expect(source(page)).toHaveValue('{{ n}}')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('<p>')
    await expect(source(page)).toHaveValue('<p></p>')
    // Undo history spans an example load: Ctrl+Z brings your code back
    await type(page, '<p>mine</p>\n')
    page.once('dialog', (d) => d.accept())
    await page.getByLabel('Example').selectOption('Todo list')
    await expect(source(page)).toHaveValue(/@for/)
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(source(page)).toHaveValue('<p>mine</p>\n')
  })

  test('#1389: styles.css is a file: the preview\'s stylesheet, seen and changed live, and shared with the code', async ({ page }) => {
    await open(page)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }))
    const files = page.getByRole('tablist', { name: 'Files' })
    await expect(files.getByRole('tab')).toHaveText(['App.tscl', 'styles.css'])
    await expect(preview(page).locator('button')).toBeVisible()
    const accent = await preview(page).locator('button').evaluate((el) => getComputedStyle(el).borderTopColor)
    await files.getByRole('tab', { name: 'styles.css' }).click()
    const css = page.locator('#repl-file-css .cm-content')
    await expect(page.locator('#repl-styles-code')).toHaveValue(/:where\(button\) \{/) // the default look, every rule of it
    await expect(page.locator('#repl-file-app')).toBeHidden()
    // An edit shows in the preview as it's typed: no run.
    await css.focus()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.insertText('\nbutton { border-color: rgb(255, 0, 0); }\n')
    await expect(preview(page).locator('button')).toHaveCSS('border-top-color', 'rgb(255, 0, 0)')
    expect(accent).not.toBe('rgb(255, 0, 0)')
    // Format works on the file that's open.
    await page.keyboard.insertText('p{margin:0}')
    await page.getByRole('button', { name: /^Format/ }).click()
    await expect(page.locator('#repl-styles-code')).toHaveValue(/p \{\n  margin: 0;\n\}/)
    // Arrows move between the files, as tabs do.
    await files.getByRole('tab', { name: 'styles.css' }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(files.getByRole('tab', { name: 'App.tscl' })).toBeFocused()
    await expect(page.locator('#repl-file-app')).toBeVisible()
    // The link carries both files: opened elsewhere, the changed styles come too.
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.locator('.repl-status')).toContainText('Link copied')
    const other = await page.context().newPage()
    await open(other, '/repl' + new URL(page.url()).hash)
    await other.getByRole('tab', { name: 'styles.css' }).click()
    await expect(other.locator('#repl-styles-code')).toHaveValue(/border-color: rgb\(255, 0, 0\)/) // as formatted
    // And so does the draft kept for the next visit.
    await page.goto('/repl')
    await page.locator('.repl[data-ready]').waitFor()
    await expect(preview(page).locator('button')).toHaveCSS('border-top-color', 'rgb(255, 0, 0)')
  })

  test('#1390: a docs sample opens in the playground from its "Open in playground" link', async ({ page }) => {
    await page.goto('/guide/state')
    const block = page.locator('.code-block', { has: page.getByRole('link', { name: 'Open in playground' }) }).first()
    const sample = (await block.locator('code').innerText()).trim()
    await block.getByRole('link', { name: 'Open in playground' }).click()
    await expect(page).toHaveURL(/\/repl#[A-Za-z0-9_-]+$/)
    await page.locator('.repl[data-ready]').waitFor()
    expect((await page.locator('#repl-code').inputValue()).trim()).toBe(sample)
    // Held, as any link's code: read, then run.
    await page.getByRole('button', { name: /^Run/ }).first().click()
    await expect(preview(page).locator('body')).not.toBeEmpty()
  })

  test('#1390: /repl/embed is the playground alone, for a lesson or a blog\'s iframe', async ({ page }) => {
    const { deflateRawSync } = await import('node:zlib')
    const sample = '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">Clicked {{ n }}</button>\n'
    const hash = deflateRawSync(sample).toString('base64url')
    // In a page's iframe, as a blog would have it.
    await page.goto('/')
    await page.evaluate((src) => {
      const frame = Object.assign(document.createElement('iframe'), { src, title: 'Playground' })
      frame.style.cssText = 'width: 1100px; height: 600px'
      document.body.prepend(frame)
    }, '/repl/embed#' + hash)
    const embed = page.frameLocator('iframe[title="Playground"]')
    await expect(embed.locator('.repl[data-ready]')).toBeAttached()
    // No site around it: no header, no examples, no Share (the page's address isn't the reader's).
    await expect(embed.locator('.td-site-header')).toBeHidden()
    await expect(embed.getByLabel('Example')).toHaveCount(0)
    await expect(embed.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)
    await expect(embed.locator('#repl-code')).toHaveValue(sample)
    // On one of this site's own pages its code runs at once: no Run to press.
    await expect(embed.getByRole('button', { name: 'Run the shared code' })).toHaveCount(0)
    await expect(embed.frameLocator('#repl-preview iframe:not([hidden])').getByRole('button')).toHaveText('Clicked 0')
    // "Open in playground" takes the code as it is now, in a new tab.
    const openLink = embed.getByRole('link', { name: /Open in playground/ })
    await expect(openLink).toHaveAttribute('target', '_blank')
    await expect(openLink).toHaveAttribute('href', '/repl#' + hash)
    await embed.locator('#repl-file-app .cm-content').focus()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.insertText('<p>more</p>\n')
    await expect(openLink).not.toHaveAttribute('href', '/repl#' + hash)
    // A reader's edits in an embed don't become their playground draft.
    await page.waitForTimeout(600)
    expect(await page.evaluate(() => localStorage.getItem('clarusjs-repl-draft'))).toBeNull()
  })

  test('the rich text editor guide: a working editor with an extension of its own, in the playground on the page', async ({ page }) => {
    await page.goto('/guide/editor-composer')
    const embed = page.frameLocator('iframe.playground-embed')
    await page.locator('iframe.playground-embed').scrollIntoViewIfNeeded()
    await expect(page.locator('iframe.playground-embed')).toHaveAttribute('title', 'Playground: A highlight extension')
    // It runs at once (one of the site's own pages): the editor's modules load into the preview with it.
    const preview = embed.frameLocator('#repl-preview iframe:not([hidden])')
    const text = preview.locator('[contenteditable=true]')
    await expect(text).toContainText('Select some text')
    await expect(preview.locator('mark')).toHaveText('Highlight')
    // The extension's input rule, then its toolbar command.
    await text.click()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type(' Then ==this== and a == b.')
    // (&nbsp;: a space typed after a mark is stored as one, #1415)
    await expect(preview.locator('pre')).toContainText(/<mark>this<\/mark>(?: |&nbsp;)and a == b\./)
    await page.keyboard.press('ControlOrMeta+a')
    // A selection with some highlight in it: the first press takes it off (as ProseMirror's toggleMark does), the next
    // puts it on all of it.
    const highlightButton = preview.getByRole('button', { name: 'Highlight' })
    await highlightButton.click()
    await expect(preview.locator('pre')).not.toContainText('<mark>')
    await highlightButton.click()
    await expect(highlightButton).toHaveAttribute('aria-pressed', 'true')
    await expect(preview.locator('pre')).toHaveText(/^<p><mark>Select some text/)
    // Open in playground carries the code there.
    await expect(embed.getByRole('link', { name: /Open in playground/ })).toHaveAttribute('href', /^\/repl#/)
  })

  test('an embed on another site\'s page waits for Run, as a link\'s code does', async ({ page, baseURL }) => {
    const { deflateRawSync } = await import('node:zlib')
    const hash = deflateRawSync('<p id="ran">ran</p>\n').toString('base64url')
    // A page on another origin (another port), as a blog's would be, with the embed from the site.
    const { createServer } = await import('node:http')
    const blog = createServer((_, res) => {
      res.setHeader('content-type', 'text/html')
      res.end(`<iframe src="${baseURL}/repl/embed#${hash}" title="Playground" style="width:1100px;height:600px"></iframe>`)
    })
    await new Promise<void>((done) => blog.listen(0, 'localhost', done))
    const { port } = blog.address() as import('node:net').AddressInfo
    await page.goto(`http://localhost:${port}/`)
    const embed = page.frameLocator('iframe[title="Playground"]')
    await expect(embed.locator('.repl[data-ready]')).toBeAttached()
    await expect(embed.getByRole('button', { name: 'Run the shared code' })).toBeVisible()
    await embed.getByRole('button', { name: 'Run the shared code' }).click()
    await expect(embed.frameLocator('#repl-preview iframe:not([hidden])').locator('#ran')).toHaveText('ran')
    blog.close()
  })

  test('#1390: the embed page is kept out of search engines', async ({ page }) => {
    await page.goto('/repl/embed')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })

  test('#1390: Download gives the code as a Vite project, both files in it', async ({ page }) => {
    await open(page)
    await type(page, '<script>\n  let n = state(1)\n</script>\n<p>{{ n }}</p>\n')
    await page.getByRole('button', { name: 'Editor settings' }).click() // under the cog: the toolbar stays minimal
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as a Vite project' }).click()])
    expect(file.suggestedFilename()).toBe('clarusjs-playground.zip')
    const { spawnSync } = await import('node:child_process')
    const read = spawnSync('python3', ['-c', 'import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({n: z.read(n).decode() for n in z.namelist()}))', await file.path()], { encoding: 'utf8' })
    const files = JSON.parse(read.stdout)
    expect(files['src/pages/index.tscl']).toBe("@import '../styles.css'\n<script>\n  let n = state(1)\n</script>\n<p>{{ n }}</p>\n")
    expect(files['src/styles.css']).toContain(':where(button)')
    expect(JSON.parse(files['package.json']).scripts.dev).toBe('vite')
  })

  test('the settings popover fits a short window: it scrolls, so its last control is reachable', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 })
    await open(page)
    await page.getByRole('button', { name: 'Editor settings' }).click()
    const box = (await page.locator('#repl-settings').boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(600)
    const last = page.getByRole('button', { name: 'Download as a Vite project' })
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
  })

  test('#1391: another clarusjs version opens its own playground with the component', async ({ page }) => {
    await page.route('**/v0.26/repl/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>v0.26</title>' }))
    await open(page)
    const source = '<script>\n  let n = state(2)\n</script>\n<p>{{ n }}</p>\n'
    await type(page, source)
    await page.getByRole('button', { name: 'Editor settings' }).click()
    const version = page.getByLabel('clarusjs version')
    await expect(version.locator('option').first()).toHaveText(/\(this one\)$/)
    await version.selectOption('0.26')
    await expect(page).toHaveURL(/\/v0\.26\/repl\/#[A-Za-z0-9_-]+$/)
    const { inflateRawSync } = await import('node:zlib')
    expect(inflateRawSync(Buffer.from(new URL(page.url()).hash.slice(1), 'base64url')).toString()).toBe(source)
  })

  test('a status message can be closed, and goes by itself after a few seconds', async ({ page }) => {
    await open(page)
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined })) // the clipboard path
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    const status = page.locator('.repl-status')
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(status).toContainText('Link copied')
    await status.getByRole('button', { name: 'Dismiss the message' }).click()
    await expect(status).toHaveText('')
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(status).toContainText('Link copied')
    await expect(status).toHaveText('', { timeout: 9_000 })
  })

  test('#1389: your code is kept: back after a reload, a shared link still wins, and an example asks before replacing it', async ({ page }) => {
    await open(page)
    await type(page, '<p>mine, kept</p>\n')
    await expect(preview(page).locator('p')).toHaveText('mine, kept')
    await page.waitForTimeout(600) // saved shortly after typing stops
    await page.reload()
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
    await expect(source(page)).toHaveValue('<p>mine, kept</p>\n')
    await expect(preview(page).locator('p')).toHaveText('mine, kept')
    await expect(page.locator('.repl-status')).toHaveText('Your last code is back.')
    // An example asks first
    let asked = ''
    page.once('dialog', (d) => ((asked = d.message()), d.dismiss()))
    await page.getByLabel('Example').selectOption('Counter')
    expect(asked).toContain('Replace your code')
    await expect(source(page)).toHaveValue('<p>mine, kept</p>\n')
  })

  test('#1389: Ctrl/Cmd+Enter runs, Ctrl/Cmd+S shares, and run-as-you-type can be turned off (a Run button then)', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Editor settings' }).click()
    await page.getByLabel('Run as you type').uncheck()
    await page.keyboard.press('Escape')
    const run = page.getByRole('toolbar', { name: 'Playground actions' }).getByRole('button', { name: 'Run' })
    await expect(run).toBeVisible()
    await type(page, '<p>one</p>\n')
    await page.waitForTimeout(700)
    await expect(preview(page).locator('p')).not.toHaveText('one') // not run yet
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(preview(page).locator('p')).toHaveText('one')
    await type(page, '<p>two</p>\n')
    await run.click()
    await expect(preview(page).locator('p')).toHaveText('two')
    // Ctrl+S shares (not the browser's Save page)
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+s')
    await expect(page).toHaveURL(/#./)
    await expect(page.locator('.repl-status')).not.toBeEmpty()
    // Remembered: still manual after a reload, and back on, no Run button
    await page.reload()
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
    await expect(run).toBeVisible()
    await page.getByRole('button', { name: 'Editor settings' }).click()
    await page.getByLabel('Run as you type').check()
    await expect(run).toHaveCount(0)
  })

  test('the toolbar is minimal: examples on the left, actions in one toolbar (one tab stop, arrows inside), help under the cog', async ({ page }) => {
    await open(page)
    const bar = page.getByRole('toolbar', { name: 'Playground actions' })
    await expect(bar.getByRole('button')).toHaveText(['', '', 'Share']) // Format and settings are icons
    await expect(bar.getByRole('button', { name: 'Format' })).toBeVisible()
    // Quiet: no visible page title, label or help line in the bar (the h1 and the select's name stay for screen readers)
    await expect(page.getByRole('heading', { level: 1, name: 'Playground' })).toBeAttached()
    expect(await page.locator('.repl-title').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1)
    await expect(page.getByLabel('Example')).toBeVisible()
    await expect(page.locator('.repl-bar .repl-help')).toHaveCount(0)
    // One tab stop: arrows move inside
    await bar.getByRole('button', { name: 'Format' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('button', { name: 'Editor settings' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('button', { name: 'Share' })).toBeFocused()
    await page.keyboard.press('Home')
    await expect(bar.getByRole('button', { name: 'Format' })).toBeFocused()
    // The icon button's tooltip names it and its shortcut (shown on focus)
    await expect(page.locator('#repl-format-tip')).toBeVisible()
    await expect(page.locator('#repl-format-tip')).toHaveText('Format · Shift+Alt+F')
    // The keys are under the cog
    const cog = bar.getByRole('button', { name: 'Editor settings' })
    await cog.click()
    await expect(page.locator('#repl-settings')).toBeVisible()
    await expect(page.locator('#repl-settings')).toContainText('Esc, then Tab, leaves the editor')
    await cog.click() // the cog closes it again
    await expect(page.locator('#repl-settings')).toBeHidden()
  })

  test('#1388: the compile error under the editor is shown whole, on a phone too', async ({ page }) => {
    for (const size of [{ width: 1400, height: 760 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size)
      await open(page)
      await type(page, '<div>\n  <p>{{ count </p>\n</div>\n')
      const list = page.locator('.repl-errors')
      await expect(list).toContainText('unclosed {{')
      const box = (await list.boundingBox())!
      const fits = await list.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
      expect(fits).toBe(true)
      expect(box.height).toBeGreaterThanOrEqual(30)
      // Inside its pane, not cut off by it
      const pane = (await page.locator('.repl-editor').locator('xpath=..').boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(pane.y + pane.height + 1)
      await expect(page.locator('.cm-where')).toHaveCount(0) // no tints for code that doesn't compile
    }
  })

  test('#1388: each line is tinted by where it runs, and the browser code\'s size is shown', async ({ page }) => {
    await open(page)
    await type(page, `<script>\n  let n = state(0)\n</script>\n<div>\n  <h1>Static</h1>\n  <button type="button" (click)="n++">{{ n }}</button>\n</div>\n`)
    await expect(preview(page).locator('button')).toHaveText('0')
    const stripe = (line: number) => page.locator('.cm-where-gutter .cm-gutterElement').filter({ has: page.locator('.cm-where') }).nth(line - 1).locator('.cm-where')
    await expect(stripe(1)).toHaveAttribute('title', 'Server, then the browser') // <script>
    await expect(stripe(5)).toHaveAttribute('title', 'Server only') // the h1 (line 4 is blank: no stripe)
    await expect(stripe(6)).toHaveAttribute('title', 'Updated in the browser') // the button
    await expect(page.locator('.repl-where-key:not(.repl-file-note)')).toContainText('Updated in the browser')
    await expect(page.locator('.repl-js-size')).toHaveText(/JS \d+\.\d KB/)
    // No state: no JavaScript, and nothing updates in the browser
    await type(page, '<div>\n  <p>Hello</p>\n</div>\n')
    await expect(page.locator('.repl-js-size')).toHaveText('No JS')
    await expect(page.locator('.cm-where-live')).toHaveCount(0)
    await expect(page.locator('.cm-where-server')).toHaveCount(3)
  })

  test('#1387: types: an error in a template expression is marked where it is, hover shows a type, and names complete', async ({ page }) => {
    await open(page)
    // TypeScript loads once the editor is used: not for a visit that only looks
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /types\.worker/.test(r.name)))).toBe(false)
    await type(page, `<script>\n  let name = state('Ada')\n</script>\n<div>\n  <p>{{ name.nope }}</p>\n</div>\n`)
    await expect(page.locator('.repl[data-types]')).toBeAttached({ timeout: 30_000 })
    const mark = page.locator('.cm-lintRange-error')
    await expect(mark).toHaveText('nope')
    await mark.hover()
    await expect(page.locator('.cm-tooltip-lint')).toContainText("Property 'nope' does not exist on type 'string'")
    // Hover a name: its type
    await page.mouse.move(0, 0)
    const at = await page.locator('.cm-line', { hasText: 'let name' }).evaluate((line) => {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const i = node.textContent!.indexOf('name')
        if (i === -1) continue
        const range = document.createRange()
        range.setStart(node, i + 1)
        range.setEnd(node, i + 2)
        const r = range.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      return null
    })
    await page.mouse.move(at!.x, at!.y)
    await expect(page.locator('.cm-type-hover')).toContainText('name: string')
    // Fixed, the mark goes
    await type(page, `<script>\n  let name = state('Ada')\n</script>\n<div>\n  <p>{{ name.length }}</p>\n</div>\n`)
    await expect(mark).toHaveCount(0)
    // Completions after a dot, in a hole
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type('{{ name.toUp', { delay: 20 })
    await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('toUpperCase', { timeout: 15_000 })
    await expect(page.locator('.cm-tooltip-autocomplete li[aria-selected]')).toHaveText(/toUpperCase/)
    await page.waitForTimeout(200) // CodeMirror ignores Enter for 75ms after the list opens or updates (interactionDelay)
    await page.keyboard.press('Enter')
    await expect(source(page)).toHaveValue(/\{\{ name\.toUpperCase/)
  })

  test('#1769: types: clarusjs imports are typed, with hover on form() and completions after f.', async ({ page }) => {
    await open(page)
    await type(page, `<script>\n  import { form } from 'clarusjs/forms'\n  let values = state({ name: '' })\n  const f = form(values)\n</script>\n<p>{{ f.valid }}</p>\n`)
    await expect(page.locator('.repl[data-types]')).toBeAttached({ timeout: 30_000 })
    const at = await page.locator('.cm-line', { hasText: 'const f = form' }).evaluate((line) => {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const i = node.textContent!.indexOf('form')
        if (i === -1) continue
        const range = document.createRange()
        range.setStart(node, i + 1)
        range.setEnd(node, i + 2)
        const r = range.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      return null
    })
    await page.mouse.move(at!.x, at!.y)
    await expect(page.locator('.cm-type-hover')).toContainText('FormOptions')
    await expect(page.locator('.cm-type-hover')).toContainText("A form's engine")
    await page.mouse.move(0, 0)
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type('{{ f.subm', { delay: 20 })
    await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('submitting', { timeout: 15_000 })
  })

  test('#1386: Format tidies the code (button or Shift+Alt+F), undo brings it back, and errors are said', async ({ page }) => {
    await open(page)
    const messy = '<script>\nlet n=state(1)\n</script>\n<div><p>{{n}}</p></div>\n'
    await type(page, messy)
    await page.getByRole('button', { name: 'Format' }).click()
    await expect(source(page)).toHaveValue(/let n = state\(1\)/, { timeout: 15_000 })
    await expect(source(page)).toHaveValue(/<p>\{\{ n \}\}<\/p>/)
    await expect(page.locator('.repl-status')).toHaveText('Formatted.')
    await expect(preview(page).locator("p")).toHaveText("1") // and it runs
    await code(page).focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(source(page)).toHaveValue(messy)
    await page.keyboard.press('Shift+Alt+F')
    await expect(source(page)).toHaveValue(/let n = state\(1\)/, { timeout: 15_000 })
    await type(page, '<div>{{ n </div>\n')
    await page.getByRole('button', { name: 'Format' }).click()
    await expect(page.locator('.repl-status')).toContainText("Can't format")
    await expect(source(page)).toHaveValue('<div>{{ n </div>\n')
  })

  test('#1386: the cog opens editor settings: theme, size, font and wrapping, remembered across visits', async ({ page }) => {
    await open(page)
    const settings = page.locator('#repl-settings')
    const editor = page.locator('.repl-editor .cm-editor')
    const style = (prop: string) => editor.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop)
    await expect(settings).toBeHidden()
    await page.getByRole('button', { name: 'Editor settings' }).click()
    await expect(settings).toBeVisible()
    // Under its cog, not somewhere else on the page
    const cog = (await page.getByRole('button', { name: 'Editor settings' }).boundingBox())!
    const box = (await settings.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(cog.y + cog.height)
    expect(box.y - (cog.y + cog.height)).toBeLessThan(16)
    expect(box.x).toBeLessThan(cog.x + cog.width)
    expect(box.x + box.width).toBeGreaterThan(cog.x)
    await settings.getByLabel('Theme', { exact: true }).selectOption('hc-dark')
    await expect.poll(() => style('background-color')).toBe('rgb(0, 0, 0)')
    expect(await style('font-size')).toBe('14px')
    await settings.getByRole('button', { name: 'Larger text' }).click()
    await settings.getByRole('button', { name: 'Larger text' }).click()
    await expect(settings.locator('output')).toHaveText('16px')
    await expect.poll(() => style('font-size')).toBe('16px')
    await settings.getByLabel('Font', { exact: true }).selectOption('system')
    expect(await page.locator('.repl-editor .cm-scroller').evaluate((el) => getComputedStyle(el).fontFamily)).toContain('ui-monospace')
    await settings.getByLabel('Wrap long lines').check()
    await expect(page.locator('.repl-editor .cm-content')).toHaveClass(/cm-lineWrapping/)
    await page.keyboard.press('Escape') // a popover: Escape closes it
    await expect(settings).toBeHidden()
    // Remembered
    await page.reload()
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
    await expect.poll(() => style('background-color')).toBe('rgb(0, 0, 0)')
    expect(await style('font-size')).toBe('16px')
    await expect(page.locator('.repl-editor .cm-content')).toHaveClass(/cm-lineWrapping/)
  })

  test('#1386: "Match site" follows the system\'s dark scheme when the site has no choice; phones keep text at 16px or more', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await open(page)
    const editor = page.locator('.repl-editor .cm-editor')
    expect(await page.locator('html').getAttribute('data-theme')).toBeNull()
    await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(13, 17, 23)') // Dark's background
    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    // A phone: a 12px choice shows at 16px (iOS zooms into smaller text)
    await page.evaluate(() => localStorage.setItem('clarusjs-repl-editor', JSON.stringify({ size: 12 })))
    await page.setViewportSize({ width: 390, height: 800 })
    await page.reload()
    await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
    expect(await editor.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px')
  })

  test('the starter picker switches examples; over your own code it asks first', async ({ page }) => {
    await open(page)
    await page.getByLabel('Example').selectOption('Todo list')
    await expect(source(page)).toHaveValue(/@for/)
    await expect(preview(page).locator('li').first()).toBeVisible()
    await type(page, '<p>mine</p>\n')
    page.once('dialog', (d) => d.dismiss())
    await page.getByLabel('Example').selectOption('Counter')
    await expect(source(page)).toHaveValue('<p>mine</p>\n')
    page.once('dialog', (d) => d.accept())
    await page.getByLabel('Example').selectOption('Counter')
    await expect(source(page)).toHaveValue(/count/)
    // Picking the same example again works too (nothing to confirm: the code is the example's).
    await page.getByLabel('Example').selectOption('Counter')
    await expect(source(page)).toHaveValue(/count/)
  })

  test('the compiler runs in a worker: no page, /repl included, has it on its main thread', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const dist = resolve(import.meta.dirname, '../dist')
    const manifest = JSON.parse(readFileSync(resolve(dist, 'clarusjs-manifest.json'), 'utf8'))
    expect(manifest.routes['/repl'].islands.map((i: { component: string }) => i.component)).toContain('repl')
    const marker = 'unexpected closing tag' // a compiler error message
    for (const [route, info] of Object.entries<{ js: { files: string[] } }>(manifest.routes)) {
      for (const file of info.js.files) expect(readFileSync(resolve(dist, 'client', file.replace(/^\//, '')), 'utf8'), `${route}: ${file}`).not.toContain(marker)
    }
    // It is in the site, in the worker's own file (else the check above proves nothing).
    const assets = readdirSync(resolve(dist, 'client/assets'), { recursive: true }) as string[]
    const holders = assets.filter((f) => f.endsWith('.js') && readFileSync(resolve(dist, 'client/assets', f), 'utf8').includes(marker))
    expect(holders.length).toBeGreaterThan(0)
    expect(holders.every((f) => /worker/i.test(f))).toBe(true)
  })

  test('#1389: two top-level tabs, Preview and Debug; Debug holds Client, HTML and Server', async ({ page }) => {
    await open(page)
    await type(page, counter)
    await expect(preview(page).locator('button')).toHaveText('Clicked 0')
    const top = page.getByRole('tablist', { name: 'Output' })
    await expect(top.getByRole('tab')).toHaveText(['Preview', 'Debug'])
    await top.getByRole('tab', { name: 'Debug' }).click()
    const debug = page.getByRole('tablist', { name: 'Debug' })
    await expect(debug.getByRole('tab')).toHaveText(['Client', 'HTML', 'Server'])
    await debug.getByRole('tab', { name: 'Server' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Server' })).toContainText('export { __cl_render as render }')
    await debug.getByRole('tab', { name: 'Client' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Client' })).toContainText('export { __cl_attach as attach }')
    await debug.getByRole('tab', { name: 'HTML' }).click()
    await expect(page.getByRole('tabpanel', { name: 'HTML' })).toContainText('<button')
    await expect(page.getByRole('tabpanel', { name: 'HTML' })).toContainText('Clicked <!--[0-->0<!--]-->')
    // A static component ships no client code, and says so.
    await type(page, '<p>static</p>\n')
    await debug.getByRole('tab', { name: 'Client' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Client' })).toContainText('ships no JavaScript')
    await top.getByRole('tab', { name: 'Preview' }).click()
    await expect(preview(page).locator('p')).toHaveText('static')
  })

  test('#1389: the Console is a toggle beside the tabs: it opens under the preview and shows what it logs as it happens', async ({ page }) => {
    await open(page)
    await type(page, `<script>
  console.log('hello', { n: 1 }, [2, 3])
  console.warn('careful')
  function boom() { console.error('bad thing') }
</script>
<button (click)="boom()">Boom</button>
`)
    await expect(preview(page).locator('button')).toHaveText('Boom')
    const toggle = page.getByRole('button', { name: /^Console/ })
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    const drawer = page.getByRole('region', { name: 'Console' })
    await expect(drawer).toBeHidden()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    // Open beside the preview, not instead of it
    await expect(drawer).toBeVisible()
    await expect(preview(page).locator('button')).toBeVisible()
    // The script runs to render (as on the server) and again to attach (the island in the browser): both are shown
    await expect(drawer.locator('.repl-log.log .repl-text')).toHaveText(['hello {"n":1} [2,3]', 'hello {"n":1} [2,3]'])
    await expect(drawer.locator('.repl-log.log .repl-where')).toHaveText(['server', 'browser'])
    await expect(drawer.locator('.repl-log.warn .repl-text').first()).toHaveText('careful')
    await expect(drawer.locator('.repl-log.error')).toHaveCount(0)
    // Live: a click in the preview logs while the console is open; the toggle counts errors
    await preview(page).locator('button').click()
    await expect(drawer.locator('.repl-log.error .repl-text')).toHaveText('bad thing')
    await expect(drawer.locator('.repl-log.error .repl-where')).toHaveText('browser')
    await expect(toggle).toHaveAccessibleName('Console, 1 error')
    // It stays open under Debug too
    await page.getByRole('tab', { name: 'Debug' }).click()
    await expect(drawer).toBeVisible()
    await drawer.getByRole('button', { name: 'Clear' }).click()
    await expect(drawer.locator('.repl-log')).toHaveCount(0)
    await expect(drawer).toContainText('Nothing logged')
    await expect(toggle).toHaveAccessibleName('Console')
    // A new run: only its own logs
    await type(page, `<script>console.log('second')</script>\n<p>x</p>\n`)
    await expect(drawer.locator('.repl-log .repl-text')).toHaveText(['second', 'second'])
    await toggle.click()
    await expect(drawer).toBeHidden()
  })

  test('the tabs follow the keyboard: arrows move between them, in both rows', async ({ page }) => {
    await open(page)
    await page.getByRole('tab', { name: 'Preview' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Debug' })).toBeFocused()
    await expect(page.getByRole('tab', { name: 'Debug' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: 'Client' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'HTML' })).toBeFocused()
    await expect(page.getByRole('tab', { name: 'HTML' })).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('End')
    await expect(page.getByRole('tab', { name: 'Server' })).toBeFocused()
    await page.getByRole('tab', { name: 'Debug' }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
  })

})

test('text typed before the playground attaches is kept', async ({ page }) => {
  // Hold the island's script back, type, then let it load.
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(/\/assets\/.*\.js$/, async (route) => { await held; await route.continue() })
  await page.goto('/repl', { waitUntil: 'commit' }) // the held script holds DOMContentLoaded back too
  await page.locator('#repl-code').fill('<p id="early">typed early</p>\n')
  release()
  await expect(page.locator('.repl[data-ready]')).toBeAttached({ timeout: 20_000 })
  await expect(page.locator('#repl-code')).toHaveValue('<p id="early">typed early</p>\n')
  await expect(page.locator('.repl-editor .cm-content')).toContainText('typed early') // the editor took it over
  await expect(page.frameLocator('#repl-preview iframe:not([hidden])').locator('#early')).toHaveText('typed early')
})
