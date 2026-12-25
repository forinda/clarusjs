import { expect, test } from '@playwright/test'

test('accordion: opens one item at a time', async ({ page }) => {
  await page.goto('/components/accordion')
  const items = page.locator('.demo:not(.example) details')
  await items.nth(1).locator('summary').click()
  await expect(items.nth(1)).toHaveAttribute('open', '')
  await expect(items.nth(0)).not.toHaveAttribute('open', '')
})

for (const name of ['checkbox', 'switch']) {
  test(`${name}: toggles with click and Space`, async ({ page }) => {
    await page.goto(`/components/${name}`)
    await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
    const input = page.locator(`.demo:not(.example) [data-part="${name}"] input`).first()
    const out = page.locator('.demo:not(.example) .out')
    await expect(out).toHaveText('off')
    await input.click()
    await expect(out).toHaveText('on')
    await input.press('Space')
    await expect(out).toHaveText('off')
  })
}

test('radio group: arrow keys select', async ({ page }) => {
  await page.goto('/components/radio-group')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const out = page.locator('.demo:not(.example) .out')
  await expect(out).toHaveText('m')
  await page.getByRole('radio', { name: 'Medium', exact: true }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: 'Large', exact: true })).toBeChecked()
  await expect(out).toHaveText('l')
})

test('field: shows its error after an invalid submit', async ({ page }) => {
  await page.goto('/components/field')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const error = page.locator('.demo:not(.example) [data-part="error"]')
  await expect(error).toBeHidden()
  await page.locator('.demo:not(.example) button[type="submit"]').click()
  await expect(error).toBeVisible()
  await expect(error).toHaveText('Enter an email address.')
})

test('field: with data-reserve-error, the error shown on leaving moves nothing, so a press on the button below lands (#780)', async ({ page }) => {
  await page.goto('/components/field')
  const demo = page.locator('.reserve-demo')
  await demo.locator('cl-island[data-cl-ready]').first().waitFor()
  await demo.getByLabel('Email').fill('ada')
  const next = demo.getByRole('button', { name: 'Next' })
  await next.scrollIntoViewIfNeeded()
  const before = (await next.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down() // the field is left: its error appears
  await expect(demo.locator('[data-part="error"]')).toBeVisible()
  expect((await next.boundingBox())!.y).toBe(before.y)
  await page.mouse.up()
  await expect(demo.getByRole('status')).toHaveText('Next pressed 1 times')
})

test('field: with data-reserve-error, the forms engine\'s message box takes the reserved line too, so nothing moves (#1774 review)', async ({ page }) => {
  await page.goto('/components/field')
  const demo = page.locator('.reserve-demo')
  await demo.locator('cl-island[data-cl-ready]').first().waitFor()
  const next = demo.getByRole('button', { name: 'Next' })
  await next.scrollIntoViewIfNeeded()
  const before = (await next.boundingBox())!.y
  // What the engine does to a field's box: its message, shown
  await demo.locator('[data-cl-message]').first().evaluate((el) => { el.textContent = 'Enter an email address.'; (el as HTMLElement).hidden = false })
  expect((await next.boundingBox())!.y).toBe(before)
})

test('field: a description slot holds markup and is linked to the control (#1779)', async ({ page }) => {
  await page.goto('/components/field')
  const input = page.getByLabel('Password', { exact: true }).first()
  await expect(input).toHaveAttribute('aria-describedby', 'desc-password-description')
  await expect(page.locator('#desc-password-description').getByRole('link', { name: 'How we store it' })).toBeVisible()
  await expect(input).toHaveAccessibleDescription('At least 12 characters. How we store it')
})

test('dialog: opens from its trigger; Escape closes it and focus returns to the trigger', async ({ page }) => {
  await page.goto('/components/dialog')
  const trigger = page.locator('.demo:not(.example) [data-part="trigger"]')
  const dialog = page.locator('.demo:not(.example) dialog')
  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('popover: opens from its trigger and closes on a click outside', async ({ page }) => {
  await page.goto('/components/popover')
  const popover = page.locator('.demo:not(.example) [data-part="popover"]')
  await page.locator('.demo:not(.example) [data-part="trigger"]').click()
  await expect(popover).toBeVisible()
  await page.locator('h1').click()
  await expect(popover).toBeHidden()
})

test('tooltip: shows on focus and hides on Escape', async ({ page }) => {
  await page.goto('/components/tooltip')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const tip = page.locator('.demo:not(.example) [data-part="tooltip"]')
  await page.locator('.demo:not(.example) cl-island button').first().focus()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
})

test('menu: opens, arrow keys move, Escape closes and returns focus', async ({ page }) => {
  await page.goto('/components/menu')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const trigger = page.locator('.demo:not(.example) [data-part="trigger"]')
  await trigger.click()
  const items = page.getByRole('menuitem')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items.nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.demo:not(.example) [data-part="menu-list"]')).toBeHidden()
  await expect(trigger).toBeFocused()
})

// A second Enter before the browser's toggle event (which moves focus into the list) landed on the trigger and closed it
test('menu: a fast double Enter on the trigger leaves it open, on its first item', async ({ page }) => {
  await page.goto('/components/menu')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const trigger = page.locator('.demo:not(.example) [data-part="trigger"]')
  await trigger.focus()
  // Both key presses in one task, as fast as a keyboard can repeat: no toggle event between them
  await trigger.evaluate((el) => {
    for (let i = 0; i < 2; i++) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      ;(el as HTMLButtonElement).click() // Enter's activation
    }
  })
  await expect(page.locator('.demo:not(.example) [data-part="menu-list"]')).toBeVisible()
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
})

test('tabs: select by click and arrow keys; the panel follows', async ({ page }) => {
  await page.goto('/components/tabs')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const demo = page.locator('.demo:not(.example)')
  const tab = (name: string) => demo.getByRole('tab', { name, exact: true })
  await tab('pnpm').click()
  await expect(tab('pnpm')).toHaveAttribute('aria-selected', 'true')
  await expect(demo.getByRole('tabpanel')).toContainText('pnpm add clarusjs')
  await page.keyboard.press('ArrowRight')
  await expect(tab('yarn')).toHaveAttribute('aria-selected', 'true')
  await expect(demo.getByRole('tabpanel')).toContainText('yarn add clarusjs')
})

test('select: changes its value', async ({ page }) => {
  await page.goto('/components/select')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  await page.locator('.demo:not(.example) select').selectOption('l')
  await expect(page.locator('.demo:not(.example) .out')).toHaveText('Fits a chest of 104–109 cm')
})

test('combobox: filters as you type, and Enter picks', async ({ page }) => {
  await page.goto('/components/combobox')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const input = page.locator('.demo:not(.example)').getByRole('combobox')
  await input.fill('ban')
  await expect(page.locator('.demo:not(.example)').getByRole('option')).toHaveText(['Banana'])
  await input.press('ArrowDown')
  await input.press('Enter')
  await expect(input).toHaveValue('Banana')
  const out = page.locator('.demo:not(.example) .out')
  await expect(out).toHaveText('The basket is empty')
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Add to basket' }).click()
  await expect(out).toHaveText('Basket: Banana')
})

test('#1829 combobox: the list scrolls to keep the highlighted option in sight as the keys move it', async ({ page }) => {
  await page.goto('/components/combobox')
  const input = page.locator('#search-language-input')
  await page.locator('cl-island[data-cl-ready]:has(#search-language-input)').last().waitFor() // the combobox's own, inside the demo's
  await input.click()
  await expect(page.locator('#search-language-list').getByRole('option')).toHaveCount(20)
  for (let i = 0; i < 18; i++) await input.press('ArrowDown')
  const inSight = () => page.evaluate(() => {
    const list = document.getElementById('search-language-list')!.getBoundingClientRect()
    const on = document.querySelector('#search-language-list [data-highlighted]')!.getBoundingClientRect()
    return on.top >= list.top - 1 && on.bottom <= list.bottom + 1
  })
  await expect(page.locator('#search-language-list [data-highlighted]')).toHaveText('TypeScript')
  await expect.poll(inSight).toBe(true)
  await input.press('Home')
  await expect.poll(inSight).toBe(true)
  expect(await page.locator('#search-language-list').evaluate((el) => el.scrollTop)).toBe(0)
})

test('sheet: slides in from its side; Escape closes it and focus returns', async ({ page }) => {
  await page.goto('/components/sheet')
  const trigger = page.locator('.demo:not(.example) [data-part="trigger"]').first()
  await trigger.click()
  const sheet = page.locator('.demo:not(.example) dialog[data-side="right"]')
  await expect(sheet).toBeVisible()
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))) // measured after the slide
  const box = await sheet.boundingBox()
  expect(Math.round(box!.x + box!.width)).toBe(page.viewportSize()!.width) // flush with the right edge
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('alert dialog: a click outside does not close it; Escape and Cancel do (as cancel); the action does too', async ({ page }) => {
  await page.goto('/components/alert-dialog')
  const trigger = page.locator('.demo:not(.example) [data-part="trigger"]').first()
  const dialog = page.getByRole('alertdialog')
  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog).toBeHidden()
})

test('toggle: pressing flips aria-pressed; a single group keeps one pressed; arrow keys move between items', async ({ page }) => {
  await page.goto('/components/toggle')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const bold = page.locator('.demo:not(.example) [data-part="toggle"]')
  await bold.click()
  await expect(bold).toHaveAttribute('aria-pressed', 'true')
  const align = page.locator('.demo:not(.example)').getByRole('group', { name: 'Alignment' })
  await align.getByRole('button', { name: 'Center' }).click()
  await expect(align.getByRole('button', { name: 'Center' })).toHaveAttribute('aria-pressed', 'true')
  await expect(align.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('ArrowRight')
  await expect(align.getByRole('button', { name: 'Right' })).toBeFocused()
})

test('toast: a message appears in the polite region without taking focus; its action runs', async ({ page }) => {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  const save = page.locator('.demo:not(.example)').getByRole('button', { name: 'Save' })
  await save.click()
  const region = page.getByRole('region', { name: 'Notifications' })
  await expect(region.locator('[data-part="toast-message"]')).toHaveText(['Saved'])
  await expect(region.locator('[aria-live="polite"]')).toHaveCount(1)
  await expect(save).toBeFocused()
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Delete project' }).click()
  await expect(page.locator('.demo:not(.example) .out')).toHaveText('1')
  await region.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.demo:not(.example) .out')).toHaveText('0')
})

test('sidebar: the trigger collapses it on a wide screen, and a reload keeps it collapsed from the first paint', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/sidebar')
  await page.locator('.demo:not(.example) cl-island[c="sidebar-trigger"][data-cl-ready]').waitFor({ state: 'attached' })
  const nav = page.getByRole('navigation', { name: 'Project' })
  await expect(nav).toBeVisible()
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Menu' }).click()
  await expect(nav).toBeHidden()
  await page.reload()
  expect(await page.evaluate(() => document.documentElement.dataset.sidebar)).toBe('collapsed')
  await expect(nav).toBeHidden()
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Menu' }).click()
  await expect(nav).toBeVisible()
})

test('sidebar: on a phone the trigger opens it as a panel; Escape closes it', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await page.goto('/components/sidebar')
  await page.locator('.demo:not(.example) cl-island[c="sidebar-trigger"][data-cl-ready]').waitFor({ state: 'attached' })
  const nav = page.getByRole('navigation', { name: 'Project' })
  await expect(nav).toBeHidden()
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Menu' }).click()
  await expect(nav).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(nav).toBeHidden()
  await page.context().close()
})

test('toast kinds: each kind is tinted, has its icon, and says its kind to screen readers', async ({ page }) => {
  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  await page.locator('.demo:not(.example)').getByRole('button', { name: 'Fail' }).click()
  const item = page.locator('[data-part="toast"][data-type="error"]')
  await expect(item).toContainText('Error:')
  await expect(item).toContainText('Upload failed')
  await expect(item.locator('[data-part="toast-icon"] svg')).toHaveCount(1)
})

test('#tokens: combobox: one focus ring, on its box, not a second outline on the input inside', async ({ page }) => {
  await page.goto('/components/combobox')
  await page.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
  const input = page.locator('.demo [data-part="combobox"] [role="combobox"]').first()
  await input.focus()
  await page.keyboard.press('a') // keyboard focus (focus-visible)
  expect(await input.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none')
  // R2: the shared 2px ring (3:1), on the box, not a 1px border change with a faint halo.
  const box = await input.evaluate((el) => { const s = getComputedStyle(el.closest('[data-part="control"]')!); return [s.outlineStyle, s.outlineWidth, s.boxShadow] })
  expect(box).toEqual(['solid', '2px', 'none'])
})

test('#tokens: input sizes: each row\'s input, select and button line up at the bottom', async ({ page }) => {
  await page.goto('/components/input')
  for (const size of ['Small', 'Medium', 'Large']) {
    const input = (await page.getByRole('textbox', { name: `${size} search` }).boundingBox())!
    const select = (await page.getByRole('combobox', { name: `${size} status` }).boundingBox())!
    const button = (await page.getByRole('button', { name: size, exact: true }).boundingBox())!
    expect(Math.abs(input.y + input.height - (select.y + select.height)), size).toBeLessThanOrEqual(1)
    expect(Math.abs(input.y + input.height - (button.y + button.height)), size).toBeLessThanOrEqual(1)
  }
})

test('#tokens: input sizes: the selects\' labels are read, not shown, so each row is one line of controls', async ({ page }) => {
  await page.goto('/components/input')
  for (const size of ['Small', 'Medium', 'Large']) {
    const input = (await page.getByRole('textbox', { name: `${size} search` }).boundingBox())!
    const select = (await page.getByRole('combobox', { name: `${size} status` }).boundingBox())!
    expect(Math.abs(input.y - select.y), size).toBeLessThanOrEqual(1) // tops line up too: no label above the select
  }
})

test('dialog backdrop variants: the backdrop dims by data-backdrop (light, dark, none) and blurs with blur', async ({ page }) => {
  await page.goto('/components/dialog')
  const backdrop = (id: string) => page.evaluate((id) => { const d = document.getElementById(id) as HTMLDialogElement; d.showModal(); const s = getComputedStyle(d, '::backdrop'); const out = { bg: s.backgroundColor, filter: s.backdropFilter }; d.close(); return out }, id)
  const alpha = (bg: string) => Number(/rgba?\([^)]*?,\s*([\d.]+)\)/.exec(bg)?.[1] ?? /\/\s*([\d.]+)\)/.exec(bg)?.[1] ?? 1)
  expect(alpha((await backdrop('dialog-backdrop-light')).bg)).toBeCloseTo(0.2)
  expect(alpha((await backdrop('dialog-backdrop-dark')).bg)).toBeCloseTo(0.7)
  expect(alpha((await backdrop('dialog-backdrop-none')).bg)).toBeCloseTo(0)
  expect((await backdrop('dialog-backdrop-blur')).filter).toContain('blur(6px)')
})

// #910 item 6: once attached, the tab list draws one underline (its ::after) under the selected tab, and it slides to the
// next selected tab instead of jumping; the tabs' own underline gives way to it.
test('#910: tabs: the indicator lies under the selected tab and slides to the next one', async ({ page }) => {
  await page.goto('/components/tabs')
  await page.locator('.demo:not(.example) cl-island[data-cl-ready]').first().waitFor()
  const tab = (name: string) => page.getByRole('tab', { name, exact: true })
  const list = page.locator('.demo:not(.example) [role="tablist"]').first()
  const bar = () => list.evaluate((el) => { const s = getComputedStyle(el, '::after'); const m = new DOMMatrix(s.transform); return { x: m.m41, w: parseFloat(s.width) * m.a, bg: s.backgroundColor, moves: s.transitionProperty } })
  const under = async (name: string) => {
    const [t, l] = [(await tab(name).boundingBox())!, (await list.boundingBox())!]
    return { x: t.x - l.x, w: t.width }
  }
  await expect(list).toHaveAttribute('data-indicator', '')
  const first = await bar()
  const selected = await page.locator('.demo:not(.example) [role="tab"][aria-selected="true"]').first().textContent()
  expect(first.x).toBeCloseTo((await under(selected!.trim())).x, 0)
  expect(first.w).toBeCloseTo((await under(selected!.trim())).w, 0)
  expect(first.bg).not.toBe('rgba(0, 0, 0, 0)')
  expect(first.moves).toBe('transform') // #911: 1px scaled to the tab, so it slides and grows on the compositor
  // Clicked and sampled in one task (#1590 review): the transition has just started, however slow the runner is.
  const mid = await tab('yarn').evaluate((t) => { t.click(); return new DOMMatrix(getComputedStyle(t.closest('[role="tablist"]')!, '::after').transform).m41 })
  const target = await under('yarn')
  await expect.poll(async () => Math.round((await bar()).x)).toBe(Math.round(target.x))
  expect(Math.round(mid)).not.toBe(Math.round(target.x)) // under way, not there in one frame
  expect(await tab('yarn').evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe('rgba(0, 0, 0, 0)') // the list's bar draws it
})

// #911·6: the switch thumb travels by translate (compositor only), and ends where it did: its inset from the track's
// end edge, both ways round.
test('#911: the switch thumb slides by translate to the track\'s end, right to left too', async ({ page }) => {
  await page.goto('/components/switch')
  const input = page.locator('.demo:not(.example) [data-part="switch"] input').first()
  const thumb = () => input.evaluate((el) => {
    const s = getComputedStyle(el, '::after')
    const x = s.translate === 'none' ? 0 : parseFloat(s.translate)
    const start = parseFloat(s.insetInlineStart)
    return { moves: s.transitionProperty, start: start + x, end: el.getBoundingClientRect().width - (start + x + parseFloat(s.width)), x }
  })
  expect((await thumb()).moves).toBe('translate')
  // Positions without waiting for the slide; the checked state set directly, as only the CSS is under test
  await page.addStyleTag({ content: '[data-part="switch"] input::after { transition: none !important }' })
  await input.evaluate((el) => { (el as HTMLInputElement).checked = false })
  const off = await thumb()
  await input.evaluate((el) => { (el as HTMLInputElement).checked = true })
  const on = await thumb()
  expect(on.x).toBeGreaterThan(0)
  expect(Math.round(on.end)).toBe(Math.round(off.start)) // the same inset at the other end
  await input.evaluate((el) => el.closest('[data-part="switch"]')!.setAttribute('dir', 'rtl'))
  expect((await thumb()).x).toBeLessThan(0) // right to left it travels the other way
})

// #910 item 8: one reduced-motion rule for both spinners: visible but still (docs/ui-principles.md), so neither
// turns forever for someone who asked for less motion.
test('#910: under reduced motion the spinner and the button spinner are still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/components/spinner')
  const name = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).animationName)
  expect(await name('[data-part="spinner-mark"]')).toBe('none')
  await page.goto('/components/button')
  await page.locator('cl-island[c="button-loading-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Click to save' }).click()
  expect(await name('[data-part="button-spinner"]')).toBe('none')
  await expect(page.locator('[data-part="button-spinner"]').first()).toBeVisible()
})

// #1590 review: right to left, the tabs sit at the list's right end, so a narrower list moves them without resizing
// them; the indicator follows.
test('#910: right to left, the tabs indicator follows when the list narrows', async ({ page }) => {
  await page.goto('/components/tabs')
  const list = page.locator('.demo:not(.example) [role="tablist"]').first()
  await expect(list).toHaveAttribute('data-indicator', '')
  await list.evaluate((el) => { el.closest('[data-part="tabs"]')!.setAttribute('dir', 'rtl'); (el as HTMLElement).style.width = '600px' })
  const offset = () => list.evaluate((el) => {
    const t = el.querySelector('[aria-selected="true"]')!.getBoundingClientRect()
    return Math.abs(Math.round(t.left - el.getBoundingClientRect().left - el.clientLeft - new DOMMatrix(getComputedStyle(el, "::after").transform).m41))
  })
  await expect.poll(offset).toBe(0)
  await list.evaluate((el) => { (el as HTMLElement).style.width = '500px' })
  await expect.poll(offset).toBe(0)
})

test('field (#1760): a required field marks its label in the danger colour; the marker isn\'t read, the control says required', async ({ page }) => {
  await page.goto('/components/form')
  const demo = page.locator('.demo:not(.example)').first()
  const label = demo.locator('label[for="acct-name"]')
  const marker = await label.evaluate((el) => {
    const after = getComputedStyle(el, '::after')
    const probe = document.createElement('span')
    probe.style.color = 'var(--ui-danger)'
    el.append(probe)
    const danger = getComputedStyle(probe).color
    probe.remove()
    return { content: after.content, color: after.color, danger }
  })
  expect(marker.content).toBe('"*" / ""')
  expect(marker.color).toBe(marker.danger)
  await expect(demo.getByRole('textbox', { name: 'Name', exact: true })).toHaveAttribute('required', '')
  // a field that isn't required has no marker
  await page.goto('/components/field')
  const plain = await page.locator('.demo:not(.example) label[for="demo-email"]').evaluate((el) => getComputedStyle(el, '::after').content)
  expect(plain).toBe('none')
})

// Vite 8's CSS minifier writes :dir(rtl) as a :lang() list, which a dir="rtl" attribute never matches: right to left
// rules go by the attribute, so they hold in a built site.
test('right to left in a built site: a submenu arrow mirrors under dir="rtl"', async ({ page }) => {
  await page.goto('/components/menu')
  const icon = page.locator('[data-part="menu-sub-icon"]').first()
  await icon.waitFor({ state: 'attached' })
  expect(await icon.evaluate((el) => getComputedStyle(el).scale)).toBe('none')
  await icon.evaluate((el) => document.documentElement.setAttribute('dir', 'rtl'))
  expect(await icon.evaluate((el) => getComputedStyle(el).scale)).toBe('-1 1')
})
