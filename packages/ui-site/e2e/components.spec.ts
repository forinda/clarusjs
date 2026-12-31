import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { components as registry } from '../src/registry.ts'
import { axeViolations, modes, pageIn } from './helpers.ts'

for (const entry of registry) {
  const path = `/components/${entry.name}`
  test(`${entry.name}: renders and shows its source exactly`, async ({ page }) => {
    expect((await page.goto(path))?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText(entry.title)
    // After the Source heading: directly, or inside the CSS / Tailwind switch (the CSS file first).
    const blocks = page.locator(':has(> h2#source) ~ .code-block pre, :has(> h2#source) ~ * [data-flavor-code] .code-block:first-of-type pre')
    for (const [i, f] of entry.files.entries()) {
      const file = readFileSync(resolve(import.meta.dirname, '../src/registry', f), 'utf8').trimEnd()
      expect((await blocks.nth(i).innerText()).trimEnd()).toBe(file)
    }
  })

  for (const mode of modes) {
    test(`${entry.name}: passes axe and fits the screen (${mode.label})`, async ({ browser }) => {
      const page = await pageIn(browser, mode)
      await page.goto(path)
      expect(await axeViolations(page, { include: 'main' })).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.context().close()
    })
  }

  // An island example (button-loading-demo) renders the component in the browser, so its page carries the component's
  // render code; the component itself compiles to none (test/registry.test.ts).
  const islandExample = (entry.examples ?? []).some((x) => readFileSync(resolve(import.meta.dirname, '../src/registry', `${entry.name}-${x}-demo.tscl`), 'utf8').match(/<script(?!\s+server)[\s>]/)) // a <script server> one runs at build time only
  if (!entry.island && !islandExample) {
    test(`${entry.name}: no JavaScript of its own`, async ({ page }) => {
      const scripts: string[] = []
      page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      // Its own code, not an example's (an example may be an island: button-loading-demo).
      // A ui-primitives island an example opts into (accordion's keys root) isn't the component's own either.
      expect(scripts.filter((s) => !s.includes('-demo') && !s.includes('/@clarusjs/ui-primitives/') && (s.includes(`/${entry.name}-`) || s.includes(`/${entry.name}.`)))).toEqual([])
    })
  }
}

test('/components/button: eight examples, each with its code; loading blocks a second click; circles are square', async ({ page }) => {
  await page.goto('/components/button')
  for (const name of ['Variants', 'Sizes', 'Icons', 'Loading', 'Shapes', 'Full width', 'Disabled', 'With other buttons']) {
    await expect(page.getByRole('heading', { level: 3, name: new RegExp(`^${name}\\b`) })).toBeVisible()
  }
  await page.locator('cl-island[c="button-loading-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  const save = page.getByRole('button', { name: 'Click to save' })
  await save.click()
  const busy = page.getByRole('button', { name: 'Saving…' })
  await expect(busy).toHaveAttribute('aria-busy', 'true')
  await expect(busy).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Click to save' })).toBeEnabled({ timeout: 5000 })
  for (const label of ['Add', 'Search']) {
    const box = (await page.locator('main').getByRole('button', { name: label, exact: true }).first().boundingBox())! // the examples', not the header's Search
    expect(Math.round(box.width)).toBe(Math.round(box.height))
  }
  const block = (await page.getByRole('button', { name: 'Create account' }).boundingBox())!
  const container = (await page.getByRole('button', { name: 'Create account' }).locator('xpath=..').boundingBox())!
  expect(block.width).toBeGreaterThan(container.width * 0.8)
})

test('/components/input: one size scale: an input, a select and a button in a row share its height (30, 36, 44px)', async ({ page }) => {
  await page.goto('/components/input')
  const demo = page.locator('[class*="input-sizes-demo"]')
  for (const [size, px] of [['sm', 30], ['md', 36], ['lg', 44]] as const) {
    const row = demo.locator(`[data-size="${size}"]`).first()
    const heights = await Promise.all(['[data-part="text-input"]', '[data-part="control"]', '[data-part="button"]'].map((sel) => row.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().height))))
    expect(heights, size).toEqual([px, px, px])
  }
})

test('/components/input: the interactive examples: password shows and hides, clear empties and keeps the focus, the count follows', async ({ page }) => {
  await page.goto('/components/input')
  for (const c of ['input-password-demo', 'input-clear-demo', 'input-count-demo']) await page.locator(`cl-island[c="${c}"][data-cl-ready]`).waitFor({ state: 'attached' })
  const password = page.getByLabel('Password', { exact: true })
  await password.fill('hunter2')
  await expect(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue('hunter2') // the same input: what was typed stays
  await expect(page.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
  const query = page.getByLabel('Filter', { exact: true })
  await query.fill('invoices')
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(query).toHaveValue('')
  await expect(query).toBeFocused()
  const bio = page.getByLabel('Short bio')
  await bio.fill('Hello')
  await expect(page.getByText('5 / 80')).toBeVisible()
})

test('/components/input: the four variants look different; warning and invalid colour the border', async ({ page }) => {
  await page.goto('/components/input')
  const v = (name: string) => page.locator(`[data-part="text-input"][data-variant="${name}"]`).first()
  await expect(v('filled')).not.toHaveCSS('background-color', await v('borderless').evaluate((e) => getComputedStyle(e).backgroundColor))
  await expect(v('borderless')).toHaveCSS('border-top-width', '0px')
  await expect(v('underlined')).toHaveCSS('border-top-width', '0px')
  await expect(v('underlined')).not.toHaveCSS('border-bottom-width', '0px')
})

test('/components/input: inside an input group the input has no box of its own (the group is the box)', async ({ page }) => {
  await page.goto('/components/input')
  const inGroup = page.locator('[data-part="input-group"] > [data-part="text-input"]').first()
  await expect(inGroup).toHaveCSS('border-top-width', '0px')
  await expect(inGroup).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

for (const entry of registry.filter((e) => e.examples?.length)) {
  test(`${entry.name}: every example is on its page, rendered`, async ({ page }) => {
    await page.goto(`/components/${entry.name}`)
    for (const x of entry.examples!) await expect(page.locator(`[class*="${entry.name}-${x}-demo"]`).first(), x).toBeVisible()
    expect(await page.locator('.td-content h3').count()).toBeGreaterThanOrEqual(entry.examples!.length)
  })
}

test('badge: an icon and its word have room between them', async ({ page }) => {
  await page.goto('/components/badge')
  const badge = page.locator('[class*="badge-icons-demo"] [data-part="badge"]').first()
  const gap = await badge.evaluate((b) => b.querySelector('svg')!.getBoundingClientRect().right)
  const text = await badge.evaluate((b) => { const r = document.createRange(); r.selectNodeContents(b.lastChild!); return r.getBoundingClientRect().left })
  expect(text - gap).toBeGreaterThanOrEqual(3)
})

test('select: a disabled one looks disabled', async ({ page }) => {
  await page.goto('/components/select')
  const locked = page.getByLabel('Plan (locked)')
  await expect(locked).toBeDisabled()
  expect(Number(await locked.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(1)
})

test('combobox: an option already picked shows a check in the list, not only a chip', async ({ page }) => {
  await page.goto('/components/combobox')
  const demo = page.locator('[class*="combobox-multiple-demo"]')
  await demo.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
  const input = demo.getByRole('combobox')
  await input.fill('Ru')
  await input.press('ArrowDown')
  await input.press('Enter')
  await input.fill('')
  await input.press('ArrowDown')
  const rust = demo.getByRole('option', { name: 'Rust' })
  await expect(rust).toHaveAttribute('aria-selected', 'true')
  expect(await rust.evaluate((o) => getComputedStyle(o, '::after').content)).not.toBe('none')
  expect(await demo.getByRole('option', { name: 'Go' }).evaluate((o) => getComputedStyle(o, '::after').content)).toBe('none')
  // The open list is on top of what follows it on the page (the code block), not under it.
  const kotlin = demo.getByRole('option', { name: 'Kotlin' })
  await kotlin.scrollIntoViewIfNeeded()
  expect(await kotlin.evaluate((o) => { const r = o.getBoundingClientRect(); return o.contains(document.elementFromPoint(r.right - 8, r.top + r.height / 2)) })).toBe(true)
})

test('sizes: the nearest size wins: a small control inside a large row is small, and md resets it', async ({ page }) => {
  await page.goto('/components/input')
  const heights = await page.evaluate(() => {
    const input = document.querySelector('[data-part="text-input"]')!
    const control = document.querySelector('[data-part="control"]')!
    const box = document.createElement('div')
    box.dataset.size = 'lg'
    const make = (el: Element, size?: string) => { const c = el.cloneNode(true) as HTMLElement; if (size) c.dataset.size = size; else delete c.dataset.size; box.append(c); return c }
    const cases = [make(input, 'sm'), make(input, 'md'), make(input), make(control, 'sm'), make(control)]
    document.querySelector('.td-content')!.append(box)
    return cases.map((c) => Math.round(c.getBoundingClientRect().height))
  })
  expect(heights).toEqual([30, 36, 44, 30, 44])
})

test('input: a filled input keeps its warning and error borders; a filled group keeps its error border', async ({ page }) => {
  await page.goto('/components/input')
  const colors = await page.evaluate(() => {
    const input = document.querySelector('[data-part="text-input"]')!
    const group = document.querySelector('[data-part="input-group"]')!
    const root = document.querySelector('.td-content')!
    const warn = input.cloneNode() as HTMLElement
    Object.assign(warn.dataset, { variant: 'filled', status: 'warning' })
    const bad = input.cloneNode() as HTMLElement
    bad.dataset.variant = 'filled'
    bad.setAttribute('aria-invalid', 'true')
    const g = group.cloneNode(true) as HTMLElement
    g.dataset.variant = 'filled'
    g.querySelector('input')!.setAttribute('aria-invalid', 'true')
    root.append(warn, bad, g)
    const probe = (v: string) => { const p = document.createElement('p'); p.style.color = `var(${v})`; root.append(p); const c = getComputedStyle(p).color; p.remove(); return c }
    return { warn: getComputedStyle(warn).borderTopColor, bad: getComputedStyle(bad).borderTopColor, group: getComputedStyle(g).borderTopColor, warning: probe('--ui-warning'), danger: probe('--ui-danger') }
  })
  expect(colors.warn).toBe(colors.warning)
  expect(colors.bad).toBe(colors.danger)
  expect(colors.group).toBe(colors.danger)
})

test('aspect ratio: any ratio; the switcher changes the box\'s shape', async ({ page }) => {
  await page.goto('/components/aspect-ratio')
  const demo = page.locator('[class*="aspect-ratio-ratios-demo"]')
  await page.locator('cl-island[c="aspect-ratio-ratios-demo"][data-cl-ready]').waitFor({ state: 'attached' })
  const box = demo.locator('[data-part="aspect-ratio"]').first()
  const shape = async () => { const b = (await box.boundingBox())!; return Math.round((b.width / b.height) * 100) / 100 }
  await demo.getByRole('button', { name: '1:1' }).click()
  await expect.poll(shape).toBe(1)
  await demo.getByRole('button', { name: '21:9' }).click()
  await expect(demo.getByRole('button', { name: '21:9' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(shape).toBe(2.33)
})

test('button group: its buttons join: inner corners square, outer ones round', async ({ page }) => {
  await page.goto('/components/button-group')
  const radii = await page.locator('.demo:not(.example) [data-part="button-group"]').first().evaluate((g) => [...g.children].map((b) => {
    const s = getComputedStyle(b)
    return [s.borderTopLeftRadius, s.borderTopRightRadius]
  }))
  expect(radii[0]![1]).toBe('0px')
  expect(radii[1]).toEqual(['0px', '0px'])
  expect(radii.at(-1)![0]).toBe('0px')
  expect(radii[0]![0]).not.toBe('0px')
  expect(radii.at(-1)![1]).not.toBe('0px')
})

test('combobox remote example: typing asks /api/cities for the search, and lists what it answers', async ({ page }) => {
  await page.goto('/components/combobox')
  const city = page.getByRole('combobox', { name: 'City' })
  await city.scrollIntoViewIfNeeded()
  await page.locator('cl-island[data-cl-ready]', { has: city }).waitFor({ state: 'attached' })
  const asked = page.waitForRequest((r) => r.url().includes('/api/cities?q=lo'))
  await city.fill('lo')
  await asked
  const list = page.getByRole('listbox', { name: 'City' })
  await expect(list.getByRole('option', { name: 'London' })).toBeVisible()
  await expect(list.getByRole('option', { name: 'Lagos' })).toHaveCount(0) // the server filtered: "lo" isn't in Lagos
  // Answers are cached by search: going back to "lo" asks nothing again.
  await city.fill('lon')
  await expect(list.getByRole('option')).toHaveCount(1)
  const requests: string[] = []
  page.on('request', (r) => r.url().includes('/api/cities') && requests.push(r.url()))
  await city.fill('lo')
  await expect(list.getByRole('option', { name: 'Oslo' })).toBeVisible()
  await page.waitForTimeout(400) // past the 200 ms pause after the last key, when a request would go
  expect(requests).toEqual([])
  await list.getByRole('option', { name: 'London' }).click()
  await expect(city).toHaveValue('London')
})

test('combobox [search] example: a function gives the options for what\'s typed', async ({ page }) => {
  await page.goto('/components/combobox')
  const lang = page.getByRole('combobox', { name: 'Language', exact: true })
  await lang.scrollIntoViewIfNeeded()
  await page.locator('cl-island[data-cl-ready]', { has: lang }).last().waitFor({ state: 'attached' }) // the combobox's, inside the example's
  await lang.fill('el')
  const list = page.getByRole('listbox', { name: 'Language', exact: true })
  await expect(list.getByRole('option')).toHaveText(['Elixir', 'Elm'])
  await list.getByRole('option', { name: 'Elm' }).click()
  await expect(lang).toHaveValue('Elm')
})

test('a component page\'s API section lists every input, model and event, with types and defaults', async ({ page }) => {
  await page.goto('/components/combobox')
  const api = page.locator('section.component-api')
  await expect(api.getByRole('row', { name: "[src] input string ''" })).toBeVisible()
  await expect(api.getByRole('row', { name: "[(value)] model string ''" })).toBeVisible()
  await expect(api.getByRole('row', { name: /^\(search\) event/ })).toContainText('respond')
})

test('chip input: Enter and a comma add chips, Backspace removes the last, × removes one; duplicates are skipped', async ({ page }) => {
  await page.goto('/components/chip-input')
  const field = page.getByRole('textbox', { name: 'Tags' })
  await page.locator('cl-island[data-cl-ready]', { has: field }).last().waitFor({ state: 'attached' })
  const out = page.locator('.demo .out').first()
  await field.fill('js')
  await field.press('Enter')
  await expect(out).toHaveText('css, html, js')
  await field.fill('a11y, ts,')
  await expect(out).toHaveText('css, html, js, a11y, ts')
  await field.fill('css')
  await field.press('Enter')
  await expect(out).toHaveText('css, html, js, a11y, ts') // already there
  await field.press('Backspace')
  await expect(out).toHaveText('css, html, js, a11y')
  await page.getByRole('button', { name: 'Remove html' }).click()
  await expect(out).toHaveText('css, js, a11y')
  expect(await page.locator('.demo input[type="hidden"][name="tag"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['css', 'js', 'a11y'])
})

test('number field (#673): − and +, keys to jump, bounds disable a button, the formatted reading follows; typing "1." stays', async ({ page }) => {
  await page.goto('/components/number-field')
  const guests = page.getByRole('spinbutton', { name: 'Guests' })
  // Each field's own island (the demo around them is one too)
  for (const name of ['Guests', 'Price']) await page.locator('cl-island[c="number-field"][data-cl-ready]', { has: page.getByRole('spinbutton', { name }) }).waitFor({ state: 'attached' })
  const out = page.locator('.demo .out')
  await page.getByRole('button', { name: 'Increase Guests' }).click()
  await expect(guests).toHaveValue('3')
  await expect(out.first()).toHaveText('3')
  await guests.focus()
  await guests.press('PageUp') // ten steps, held at max 12
  await expect(guests).toHaveValue('12')
  await expect(page.getByRole('button', { name: 'Increase Guests' })).toBeDisabled()
  await guests.press('Home')
  await expect(guests).toHaveValue('1')
  await expect(page.getByRole('button', { name: 'Decrease Guests' })).toBeDisabled()
  await guests.press('ArrowUp') // the browser's own step
  await expect(out.first()).toHaveText('2')
  // The price: euros, German style, read out as the field's value too; steps of 0.5 on the grid
  const price = page.getByRole('spinbutton', { name: 'Price' })
  await expect(price).toHaveAttribute('aria-valuetext', /^1\.234,50\s€$/)
  await expect(page.locator('.demo output[data-part="value"]')).toHaveText(/^1\.234,50\s€$/)
  await page.getByRole('button', { name: 'Decrease Price' }).click()
  await expect(price).toHaveValue('1234')
  await expect(page.locator('.demo output[data-part="value"]')).toHaveText(/^1\.234,00\s€$/)
  // Typing goes through "7." (no number yet) without the island writing over it, and the field is the same element
  await price.evaluate((el) => { (window as unknown as { kept: Element }).kept = el })
  await price.fill('')
  await price.pressSequentially('7.5')
  await expect(price).toHaveValue('7.5')
  await expect(out.nth(1)).toHaveText('7.5')
  expect(await price.evaluate((el) => (window as unknown as { kept: Element }).kept === el)).toBe(true)
  // Empty: null
  await price.fill('')
  await expect(out.nth(1)).toHaveText('none')
})

test('checkbox group (#674): one array from many boxes; the "all" box goes mixed, all and none; a form sends each checked one', async ({ page }) => {
  await page.goto('/components/checkbox-group')
  const group = page.getByRole('group', { name: 'Toppings' })
  await page.locator('cl-island[c="checkbox-group"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const out = page.locator('.demo .out')
  const all = group.getByRole('checkbox', { name: 'All toppings' })
  await expect(out).toHaveText('cheese')
  expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true) // some: mixed
  await expect(page.locator('.demo [data-all]')).toHaveAttribute('data-indeterminate', '')
  await group.getByRole('checkbox', { name: 'Ham' }).check()
  await expect(out).toHaveText('cheese, ham')
  await all.check() // every one in allValues; the sold-out anchovies stay out
  await expect(out).toHaveText('cheese, ham, olive')
  expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(false)
  await expect(group.getByRole('checkbox', { name: 'Olives' })).toBeChecked()
  await all.uncheck()
  await expect(out).toHaveText('none')
  await expect(group.getByRole('checkbox', { name: 'Cheese' })).not.toBeChecked()
  // Keyboard: Tab to a box, Space toggles it
  await group.getByRole('checkbox', { name: 'Cheese' }).focus()
  await page.keyboard.press('Space')
  await expect(out).toHaveText('cheese')
  // One name, each checked value: what a form sends
  expect(await group.evaluate((el) => [...el.querySelectorAll('input[name="topping"]:checked')].map((i) => (i as HTMLInputElement).value))).toEqual(['cheese'])
})

test('fieldset (#675): disabling it disables every field inside; an invalid field inside marks it; described by its description', async ({ page }) => {
  await page.goto('/components/fieldset')
  const group = page.getByRole('group', { name: 'Billing address' })
  await expect(group).toHaveAccessibleDescription('As it appears on your card.')
  const street = group.getByRole('textbox', { name: 'Street' })
  const postcode = group.getByRole('textbox', { name: 'Postcode' })
  await expect(street).toBeDisabled() // the same as shipping: the whole group is off
  await expect(postcode).toBeDisabled()
  const same = page.getByRole('checkbox', { name: 'Billing address is the shipping address' })
  await page.locator('cl-island[data-cl-ready]', { has: same }).first().waitFor({ state: 'attached' })
  await same.uncheck()
  await expect(street).toBeEnabled()
  const border = () => group.evaluate((el) => getComputedStyle(el).borderTopColor)
  const valid = await border()
  await postcode.fill('12')
  await postcode.blur() // a field shows its error once it's been left
  await expect(page.locator('#demo-billing:has([data-invalid])')).toHaveCount(1)
  expect(await border()).not.toBe(valid) // the group takes the error colour
  await postcode.fill('12345')
  await expect(page.locator('#demo-billing:has([data-invalid])')).toHaveCount(0)
})

test('toolbar (#676): one Tab stop; the arrows move between its controls, Home and End jump, Tab leaves', async ({ page }) => {
  await page.goto('/components/toolbar')
  const bar = page.getByRole('toolbar', { name: 'Formatting' })
  await page.locator('cl-island[c="toolbar"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const bold = bar.getByRole('button', { name: 'Bold' })
  await bold.focus()
  await page.keyboard.press('ArrowRight')
  await expect(bar.getByRole('button', { name: 'Italic' })).toBeFocused()
  await page.keyboard.press('ArrowRight') // past the separator
  await expect(bar.getByRole('button', { name: 'Clear formatting' })).toBeFocused()
  await page.keyboard.press('End')
  await expect(bar.getByRole('link', { name: 'Help' })).toBeFocused()
  await page.keyboard.press('ArrowRight') // loops
  await expect(bold).toBeFocused()
  // One Tab stop: only the current control is in the Tab order
  expect(await bar.evaluate((el) => [...el.querySelectorAll('button, a[href]')].filter((c) => (c as HTMLElement).tabIndex === 0).length)).toBe(1)
  // The toggles format the text under the bar (#1197: what a real screen shows, not a readout)
  const sample = page.locator('.sample').first()
  await page.keyboard.press('Space')
  await expect(sample).toHaveCSS('font-weight', '700')
  await bar.getByRole('button', { name: 'Clear formatting' }).click()
  await expect(sample).toHaveCSS('font-weight', '400')
  await expect(bar.getByRole('separator').first()).toHaveAttribute('aria-orientation', 'vertical')
})

test('context menu (#677): right-click opens it at the pointer; keys move and choose; Escape closes; Shift+F10 opens it under the focused element', async ({ page }) => {
  await page.goto('/components/context-menu')
  await page.locator('cl-island[c="context-menu"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const file = page.locator('.demo .file')
  const menu = page.getByRole('menu')
  const box = (await file.boundingBox())!
  await page.mouse.click(box.x + 40, box.y + 20, { button: 'right' })
  await expect(menu).toBeVisible()
  const at = (await menu.boundingBox())!
  expect(Math.abs(at.x - (box.x + 40))).toBeLessThan(3) // where the pointer was
  expect(Math.abs(at.y - (box.y + 20))).toBeLessThan(3)
  await expect(menu.getByRole('menuitem', { name: 'Open' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(page.locator('.demo .out')).toHaveText('Starred report.pdf')
  await expect(file).toContainText('★ Starred') // #1197: the item did what it says
  await expect(file).toBeFocused() // focus back where it was
  // From the keyboard: Shift+F10 on the focused content, under it; Escape closes and returns focus
  await page.keyboard.press('Shift+F10')
  await expect(menu).toBeVisible()
  const under = (await menu.boundingBox())!
  expect(under.y).toBeGreaterThanOrEqual(box.y + box.height - 2)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(file).toBeFocused()
  // Delete takes the tile away, with Undo (focused: the tile it was on is gone) to bring it back
  await page.keyboard.press('Shift+F10')
  await expect(menu.getByRole('menuitem', { name: 'Open' })).toBeFocused() // open, and its keys go to it
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.demo .out')).toHaveText('Deleted report.pdf')
  await expect(file).toHaveCount(0)
  const undo = page.locator('.demo').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeFocused()
  await undo.click()
  await expect(page.locator('.demo .out')).toHaveText('Restored report.pdf')
  await expect(file).toContainText('★ Starred')
})

test('date field (#678): segments in the locale\'s order, typed with the keyboard; the value once complete', async ({ page }) => {
  await page.goto('/components/date-field')
  const born = page.getByRole('group', { name: 'Date of birth' })
  await page.locator('cl-island[c="date-field"][data-cl-ready]').first().waitFor({ state: 'attached' })
  await expect(born.getByRole('spinbutton')).toHaveCount(3)
  const month = born.getByRole('spinbutton', { name: 'month' })
  await expect(month).toHaveAttribute('aria-valuetext', 'July')
  await month.focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.demo .out').first()).toHaveText('1990-08-14')
  // German order: day, month, year; typing fills each and moves on
  const de = page.getByRole('group', { name: 'Beginn' })
  expect(await de.getByRole('spinbutton').evaluateAll((s) => s.map((e) => e.getAttribute('data-segment')))).toEqual(['day', 'month', 'year'])
  await de.getByRole('spinbutton', { name: 'day' }).focus()
  await page.keyboard.type('0502')
  await expect(de.getByRole('spinbutton', { name: 'year' })).toBeFocused()
  await page.keyboard.type('2025')
  await expect(page.locator('.demo .out').nth(1)).toHaveText('2025-02-05')
  await expect(page.locator('.demo [data-part="date-field"]').nth(1)).toHaveAttribute('data-invalid', '') // before min
})

test('time field (#679): hour, minute and AM/PM; ↑ on AM/PM; a 24-hour field with seconds', async ({ page }) => {
  await page.goto('/components/time-field')
  const opens = page.getByRole('group', { name: 'Opens at' })
  await page.locator('cl-island[c="time-field"][data-cl-ready]').first().waitFor({ state: 'attached' })
  await opens.getByRole('spinbutton', { name: 'AM/PM' }).focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.demo .out').first()).toHaveText('21:30')
  const alarm = page.getByRole('group', { name: 'Alarm (24-hour, with seconds)' })
  await expect(alarm.getByRole('spinbutton')).toHaveCount(3)
  await alarm.getByRole('spinbutton', { name: 'hour' }).focus()
  await page.keyboard.type('230500')
  await expect(page.locator('.demo .out').nth(1)).toHaveText('23:05:00')
})

test('autocomplete (#680): typed text is the value; suggestions filter; ↓ Enter take one; [inline] completes in place', async ({ page }) => {
  await page.goto('/components/autocomplete')
  await page.locator('cl-island[c="autocomplete"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const city = page.getByRole('combobox', { name: 'City', exact: true })
  await city.pressSequentially('bu')
  const list = page.getByRole('listbox', { name: 'City', exact: true })
  await expect(list.getByRole('option')).toHaveText(['Bucharest', 'Budapest'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(city).toHaveValue('Budapest')
  await expect(list).toBeHidden()
  await expect(page.locator('.demo .out').first()).toHaveText('Budapest')
  // Free text: anything typed stays the value
  await city.fill('')
  await city.pressSequentially('Mombasa')
  await page.keyboard.press('Escape')
  await expect(page.locator('.demo .out').first()).toHaveText('Mombasa')
  // In place: "Nai" fills in "robi", selected
  const from = page.getByRole('combobox', { name: 'From (completes in place)' })
  await from.pressSequentially('Nai')
  await expect(from).toHaveValue('Nairobi')
  expect(await from.evaluate((el) => [(el as HTMLInputElement).selectionStart, (el as HTMLInputElement).selectionEnd])).toEqual([3, 7])
})

test('preview card (#681): opens after hovering the link, stays while on the card, closes after leaving; focus opens it', async ({ page }) => {
  await page.goto('/components/preview-card')
  await page.locator('cl-island[c="preview-card-trigger"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const link = page.locator('.demo').getByRole('link', { name: 'clarusjs', exact: true })
  const card = page.locator('#demo-repo')
  await link.hover()
  await expect(card).toBeVisible({ timeout: 3000 })
  await card.hover() // onto the card: it stays
  await page.waitForTimeout(800)
  await expect(card).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(card).toBeHidden({ timeout: 3000 })
  await link.focus()
  await expect(card).toBeVisible({ timeout: 3000 })
  await page.keyboard.press('Escape')
  await expect(card).toBeHidden()
})

test('menubar (#682): ← → between menus; ↓ opens one; inside, → opens the next; hovering another switches', async ({ page }) => {
  await page.goto('/components/menubar')
  await page.locator('cl-island[c="menubar"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const bar = page.getByRole('menubar', { name: 'Editor' })
  const file = bar.getByRole('menuitem', { name: 'File' })
  await file.focus()
  await page.keyboard.press('ArrowRight')
  await expect(bar.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeFocused()
  await page.keyboard.press('ArrowRight') // the next menu, open
  await expect(page.getByRole('menuitem', { name: 'Zoom in' })).toBeFocused()
  await expect(page.locator('#demo-mb-edit-list')).toBeHidden()
  await page.keyboard.press('Enter')
  // #1197: each menu acts on the document (items chosen with Enter: a pointer waits on a list still settling)
  const doc = page.locator('.demo').getByRole('textbox', { name: 'Document' })
  const out = page.locator('.demo .out')
  await expect(out).toHaveText('Saved · 125%')
  expect(await doc.evaluate((el) => el.style.fontSize)).toBe('125%')
  await bar.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('menuitem', { name: 'Undo' }).press('Enter')
  await expect(doc).toHaveValue('Dear Ada,')
  await expect(out).toHaveText('Not saved · 125%')
  await bar.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('menuitem', { name: 'Redo' }).press('Enter')
  await expect(doc).toHaveValue('Dear Ada, the engine ran all night.')
  await expect(out).toHaveText('Saved · 125%')
  await bar.getByRole('menuitem', { name: 'File' }).click()
  await page.getByRole('menuitem', { name: 'New' }).press('Enter')
  await expect(doc).toHaveValue('')
  await expect(out).toHaveText('Not saved · 125%')
  await bar.getByRole('menuitem', { name: 'File' }).click()
  await page.getByRole('menuitem', { name: 'Save' }).press('Enter')
  await expect(out).toHaveText('Saved · 125%')
  // Typing shows at once that it isn't saved; leaving the field makes it one edit Undo takes back
  await doc.fill('Hello')
  await expect(out).toHaveText('Not saved · 125%')
  await doc.blur()
  await bar.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('menuitem', { name: 'Undo' }).press('Enter')
  await expect(doc).toHaveValue('')
  await expect(out).toHaveText('Saved · 125%')
  // Pointer: open File, then hover Edit: Edit's menu instead
  await file.click()
  await expect(page.locator('#demo-mb-file-list')).toBeVisible()
  await bar.getByRole('menuitem', { name: 'Edit' }).hover()
  await expect(page.locator('#demo-mb-edit-list')).toBeVisible()
  await expect(page.locator('#demo-mb-file-list')).toBeHidden()
})

test('navigation menu (#683): links stay links; a click or hover opens a panel under the bar; the indicator follows; Escape closes', async ({ page }) => {
  await page.goto('/components/nav-menu')
  await page.locator('cl-island[c="nav-menu"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const nav = page.getByRole('navigation', { name: 'Example site' })
  await expect(nav.getByRole('link', { name: 'Pricing' })).toBeVisible()
  expect(await nav.getByRole('menuitem').count()).toBe(0) // no menu roles
  const products = nav.getByRole('button', { name: 'Products' })
  await products.click()
  const panel = page.locator('#demo-nav-products')
  await expect(panel).toBeVisible()
  await expect(products).toHaveAttribute('aria-expanded', 'true')
  const bar = (await nav.boundingBox())!, box = (await panel.boundingBox())!
  expect(Math.abs(box.width - bar.width)).toBeLessThan(2) // as wide as the bar, under it
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
  const x = () => nav.locator('[data-part="nav-indicator"]').evaluate((el) => getComputedStyle(el).getPropertyValue('--ui-nav-indicator-x'))
  const first = await x()
  // From one open panel, hovering the next trigger switches at once; the indicator moves
  await nav.getByRole('button', { name: 'Learn' }).hover()
  await expect(page.locator('#demo-nav-learn')).toBeVisible()
  await expect(panel).toBeHidden()
  expect(await x()).not.toBe(first)
  await page.keyboard.press('Escape')
  await expect(page.locator('#demo-nav-learn')).toBeHidden()
})

test('navigation menu, click only (#1260): hovering opens nothing, a click opens a panel, leaving the bar keeps it open', async ({ page }) => {
  await page.goto('/components/nav-menu')
  await page.locator('cl-island[c="nav-menu"][data-cl-ready]').nth(1).waitFor({ state: 'attached' })
  const nav = page.getByRole('navigation', { name: 'Click only' })
  const docs = page.locator('#demo-nav-click-docs'), community = page.locator('#demo-nav-click-community')
  await nav.getByRole('button', { name: 'Docs' }).hover()
  await page.waitForTimeout(400) // past the hover delay
  await expect(docs).toBeHidden()
  await nav.getByRole('button', { name: 'Docs' }).click()
  await expect(docs).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Docs' })).toHaveAttribute('aria-expanded', 'true')
  // To the next trigger, from an open panel: nothing opens; off the bar: the panel stays
  await nav.getByRole('button', { name: 'Community' }).hover()
  await page.waitForTimeout(400)
  await expect(community).toBeHidden()
  await page.mouse.move(5, 5)
  await page.waitForTimeout(500) // past the close delay
  await expect(docs).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(docs).toBeHidden()
})

test('drag and drop (#684): the pointer drags a card to another column; the keyboard picks one up, moves and drops it, announced', async ({ page }) => {
  await page.goto('/components/drag-drop')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('.board') }).first().waitFor({ state: 'attached' })
  const column = (name: string) => page.locator(`[data-drop][aria-label="${name}"]`)
  // Pointer: "Fix the build" from To do onto Done
  const card = page.locator('[data-drag="Fix the build"]')
  const target = (await column('Done').boundingBox())!
  await card.hover()
  await page.mouse.down()
  await page.mouse.move(target.x + 20, target.y + target.height - 10, { steps: 8 })
  await page.mouse.up()
  await expect(column('Done').locator('[data-drag]')).toHaveText(['Ship 0.20', 'Fix the build'])
  // Keyboard: "Write the docs" picked up, → to Doing, dropped there; focus stays on it
  await page.locator('[data-drag="Write the docs"]').focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.board [role="status"]')).toContainText('Picked up Write the docs')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.board [role="status"]')).toHaveText('Doing, position 1 of 2')
  await page.keyboard.press('Space')
  await expect(column('Doing').locator('[data-drag]')).toHaveText(['Write the docs', 'Review the pull request'])
  await expect(page.locator('[data-drag="Write the docs"]')).toBeFocused()
  await expect(page.locator('.board [role="status"]')).toHaveText('Dropped Write the docs in Doing, position 1 of 2')
})

test('sortable list (#685): the keyboard and the pointer reorder rows; [(value)] follows', async ({ page }) => {
  await page.goto('/components/sortable-list')
  await page.locator('cl-island[c="sortable-list"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const rows = page.locator('[data-part="sortable-item"]')
  const order = page.locator('.order output')
  await page.locator('[data-drag="design"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(order).toHaveText('build, design, test, ship')
  await expect(page.locator('[data-drag="design"]')).toBeVisible()
  // The rows slide to their places (FLIP): measured mid-slide, they'd be off by part of a row
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  // Pointer: ship dragged above build
  const ship = page.locator('[data-drag="ship"]'), top = (await rows.first().boundingBox())!
  await ship.hover()
  await page.mouse.down()
  await page.mouse.move(top.x + 20, top.y + 4, { steps: 8 })
  await page.mouse.up()
  await expect(order).toHaveText('ship, build, design, test')
})

test('sortable list: rows show they can be dragged (a grip, a hover state, a hint) and the picked-up one lifts', async ({ page }) => {
  await page.goto('/components/sortable-list')
  await page.locator('cl-island[c="sortable-list"][data-cl-ready]').first().waitFor({ state: 'attached' })
  await expect(page.locator('.demo .hint').first()).toHaveText('Drag a row to reorder, or focus one and press Space, then the arrow keys.')
  const row = page.locator('[data-part="sortable-item"]').first()
  const grip = () => row.evaluate((el) => { const s = getComputedStyle(el, '::before'); return { w: parseFloat(s.width), h: parseFloat(s.height), image: s.backgroundImage, color: s.color } })
  const g = await grip()
  expect(g.w).toBeGreaterThanOrEqual(10)
  expect(g.h).toBeGreaterThanOrEqual(15)
  expect(g.image).toContain('radial-gradient')
  // The grip sits before the text, on its line
  const [gripBox, text] = await row.evaluate((el) => { const r = el.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(el); const t = [...range.getClientRects()].at(-1)!; return [r.left, t.left] })
  expect(text).toBeGreaterThan(gripBox + 10)
  const look = () => row.evaluate((el) => { const s = getComputedStyle(el); return { border: s.borderTopColor, bg: s.backgroundColor, scale: s.scale } })
  const rest = await look()
  await row.hover()
  await expect.poll(look).not.toEqual(rest)
  expect((await look()).border).not.toBe(rest.border)
  expect((await grip()).color).not.toBe(g.color)
  // Picked up with Space: lifted (scale) with the accent edge; Escape puts it back
  await page.mouse.move(0, 0)
  await row.focus()
  await page.keyboard.press('Space')
  await expect(row).toHaveAttribute('data-grabbed', '')
  await expect.poll(async () => (await look()).scale).toBe('1.02')
  await page.keyboard.press('Escape')
  // Picked up by the pointer, so hovered too: the accent edge still wins over the hover one
  const accent = await row.evaluate((el) => { const p = document.createElement('i'); p.style.color = 'var(--ui-accent)'; el.append(p); const c = getComputedStyle(p).color; p.remove(); return c })
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + 40, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y + box.height / 2 + 6, { steps: 3 })
  await expect(row).toHaveAttribute('data-grabbed', '')
  await expect.poll(async () => (await look()).border).toBe(accent)
  await page.mouse.up()
  await expect(row).not.toHaveAttribute('data-grabbed', '')
})

test('#844: the sortable list is one Tab stop; arrows move focus, and move the item only once it is picked up', async ({ page }) => {
  await page.goto('/components/sortable-list')
  await page.locator('cl-island[c="sortable-list"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const list = page.locator('[data-part="sortable-items"]').first()
  const items = list.locator('[data-part="sortable-item"]')
  await expect(items.first()).toHaveAttribute('aria-roledescription', 'sortable item')
  const help = await items.first().getAttribute('aria-describedby')
  await expect(page.locator(`[id="${help}"]`)).toContainText('Space')
  expect(await items.evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length)).toBe(1)
  await items.first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(items.nth(1)).toBeFocused()
  expect(await items.evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length)).toBe(1)
  // picked up, the arrow moves the item and focus stays on it
  const name = await items.nth(1).getAttribute('data-drag')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(items.nth(2)).toHaveAttribute('data-drag', name!)
  await expect(list.locator(`[data-drag="${name}"]`)).toBeFocused()
})

test('swipe (#686): a row swiped left shows its action, the keyboard reaches it too; a toast swiped away; a sheet dragged closed', async ({ page }) => {
  const drag = async (from: { x: number; y: number }, dx: number, dy = 0) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 })
    await page.mouse.up()
  }
  const centre = async (l: import('@playwright/test').Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  await page.goto('/components/swipe')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('.rows') }).first().waitFor({ state: 'attached' })
  const first = page.locator('.rows .row').first()
  await drag(await centre(first.locator('.content')), -200)
  await expect(first).toHaveAttribute('data-open', '')
  await first.getByRole('button', { name: 'Archive' }).click()
  await expect(page.locator('.rows .row')).toHaveCount(2)
  // Keyboard: Tab reaches the next row's action
  await page.keyboard.press('Tab')
  await expect(page.locator('.rows .row').first().getByRole('button', { name: 'Archive' })).toBeFocused()

  await page.goto('/components/toast')
  await page.locator('cl-island[c="toast-region"][data-cl-ready]').first().waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Info', exact: true }).first().click()
  const toast = page.locator('[data-part="toast"]').first()
  await expect(toast).toBeVisible()
  await drag(await centre(toast.locator('[data-part="toast-message"]')), 250)
  await expect(page.locator('[data-part="toast"]')).toHaveCount(0)

  await page.goto('/components/sheet')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('#demo-sheet') }).first().waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Open filters' }).click()
  const sheet = page.locator('#demo-sheet')
  await expect(sheet).toBeVisible()
  await page.waitForTimeout(300) // its opening slide
  await drag(await centre(sheet.locator('p')), 300)
  await expect(sheet).toBeHidden()
})

test('virtual list (#687): a few rows of 10,000 rendered; scrolling to the end renders the last; End and ↑ move focus through the whole list', async ({ page }) => {
  await page.goto('/components/virtual-list')
  const box = page.getByRole('region', { name: 'Orders' })
  await page.locator('cl-island[data-cl-ready]', { has: box }).first().waitFor({ state: 'attached' })
  const rows = box.locator('[data-index]')
  expect(await rows.count()).toBeLessThan(60)
  await box.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(box.locator('[data-index="9999"]')).toContainText('Order #10000')
  expect(await rows.count()).toBeLessThan(60)
  await box.evaluate((el) => { el.scrollTop = 0 })
  await box.locator('[data-index="0"]').click()
  await page.keyboard.press('End')
  await expect(box.locator('[data-index="9999"]')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(box.locator('[data-index="9998"]')).toBeFocused()
  await expect(box.locator('[data-index="9998"]')).toHaveAttribute('aria-posinset', '9999')
})

test('virtual grid (#688): only cells in view rendered; Tab to the grid lands on a cell; arrows and Ctrl+End move through all of it', async ({ page }) => {
  await page.goto('/components/virtual-grid')
  const grid = page.getByRole('grid', { name: 'Sales by week' })
  await page.locator('cl-island[data-cl-ready]', { has: grid }).first().waitFor({ state: 'attached' })
  expect(await grid.getByRole('gridcell').count()).toBeLessThan(400)
  await grid.focus()
  await expect(grid.locator('[data-row="0"][data-col="0"]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await expect(grid.locator('[data-row="1"][data-col="1"]')).toBeFocused()
  await page.keyboard.press('Control+End')
  const last = grid.locator('[data-row="9999"][data-col="25"]')
  await expect(last).toBeFocused()
  await expect(last).toHaveAttribute('aria-colindex', '26')
  await expect(grid.getByRole('columnheader', { name: 'Week 25' })).toBeVisible() // the header follows the columns
  await expect(last).toBeInViewport()
  await page.keyboard.press('Home')
  await expect(grid.locator('[data-row="9999"][data-col="0"]')).toHaveText('Store 10000')
  expect(await grid.getByRole('gridcell').count()).toBeLessThan(400)
})

test('direction (#689): under dir="rtl" arrows swap, joins and the switch thumb mirror; left to right is unchanged', async ({ page }) => {
  await page.goto('/components/direction')
  const rtl = page.getByRole('region', { name: 'Right to left' })
  await rtl.locator('cl-island[c="toggle-group"][data-cl-ready]').waitFor({ state: 'attached' })
  await rtl.locator('cl-island[c="date-field"][data-cl-ready]').waitFor({ state: 'attached' })
  // Toggle group: → from Small goes to Medium, which sits to its left
  const small = rtl.getByRole('radio', { name: 'Small' }).or(rtl.getByRole('button', { name: 'Small' })).first()
  await small.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(rtl.getByText('Medium')).toBeFocused()
  const [s, m] = await Promise.all([small.boundingBox(), rtl.getByText('Medium').boundingBox()])
  expect(m!.x).toBeLessThan(s!.x)
  // Switch: checked, the thumb sits at the left end right to left, at the right left to right
  // Where it's drawn: its left plus its translate (#911: it travels by translate), once the slide is over
  const thumb = (scope: import('@playwright/test').Locator) => scope.locator('[data-part="switch"] input').evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
    const s = getComputedStyle(el, '::after')
    return parseFloat(s.left) + (s.translate === 'none' ? 0 : parseFloat(s.translate))
  })
  expect(await thumb(rtl)).toBeLessThan(await thumb(page.getByRole('region', { name: 'Left to right' })))
  // Date field: ← goes to the next segment
  const segs = rtl.getByRole('spinbutton')
  await segs.first().focus()
  await page.keyboard.press('ArrowLeft')
  await expect(segs.nth(1)).toBeFocused()
})

test('virtual keyboard (#690): the visual viewport shrinking lifts the open bottom sheet above it; closing puts it back', async ({ page }) => {
  // A phone's keyboard, played by a stand-in visual viewport the test resizes
  await page.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1, width: innerWidth, offsetLeft: 0, pageTop: 0, pageLeft: 0 })
    Object.defineProperty(window, 'visualViewport', { value: vv })
    ;(window as unknown as { keyboard: (px: number) => void }).keyboard = (px) => { vv.height = innerHeight - px; vv.dispatchEvent(new Event('resize')) }
  })
  await page.goto('/components/virtual-keyboard')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('#demo-reply') }).first().waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Reply' }).click()
  const sheet = page.locator('#demo-reply')
  await expect(sheet).toBeVisible()
  await page.getByLabel('Message').focus()
  const bottom = async () => { const b = (await sheet.boundingBox())!; return b.y + b.height }
  const height = page.viewportSize()!.height
  await page.waitForTimeout(300) // its opening slide
  expect(Math.abs((await bottom()) - height)).toBeLessThan(2)
  await page.evaluate(() => (window as unknown as { keyboard: (px: number) => void }).keyboard(300))
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', '')
  await expect.poll(bottom).toBeLessThan(height - 298)
  await page.evaluate(() => (window as unknown as { keyboard: (px: number) => void }).keyboard(0))
  await expect.poll(bottom).toBeGreaterThan(height - 2)
})

test('form (#691): a failed submit shows the summary and focuses the first field; its links go to fields; a server error lands on its field; saved, Reset is off', async ({ page }) => {
  await page.goto('/components/form')
  const form = page.locator('form.demo')
  await page.locator('cl-island[data-cl-ready]', { has: form }).first().waitFor({ state: 'attached' })
  const name = form.getByLabel('Name', { exact: true }), email = form.getByLabel('Email', { exact: true }), username = form.getByLabel('Username')
  await name.fill('')
  await email.fill('not an email')
  await page.getByRole('button', { name: 'Save' }).click()
  // #858 A3: a summary, not an alert (the focus move to the first field reads its message)
  const summary = form.locator('[data-part="form-errors"]')
  await expect(summary).not.toHaveAttribute('role', 'alert')
  await expect(summary.getByRole('link')).toHaveText(['Enter your name', 'Enter an email address, like you@example.com'])
  await expect(name).toBeFocused()
  await summary.getByRole('link', { name: /email/ }).click()
  await expect(email).toBeFocused()
  await name.fill('Ada')
  await email.fill('ada@example.com')
  await username.fill('admin')
  // #858 A4: Save stays enabled while saving, so focus stays on it (a disabled one drops it to <body>); a second
  // press is refused by the engine
  await page.getByRole('button', { name: 'Save' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeFocused()
  await expect(summary.getByRole('link')).toHaveText(['That username is taken: try another'])
  await expect(username).toHaveAccessibleDescription(/taken/)
  await username.fill('ada2')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled()
  await expect(form.locator('[data-part="form-errors"]')).toHaveCount(0)
})

test('form (#1761): the forms engine alone shows each field\'s error, in the field\'s message box: described, invalid, styled, no alert', async ({ page }) => {
  await page.goto('/components/form')
  const form = page.locator('form.demo')
  await page.locator('cl-island[data-cl-ready]', { has: form }).first().waitFor({ state: 'attached' })
  const name = form.getByLabel('Name', { exact: true })
  await name.fill('')
  await page.getByRole('button', { name: 'Save' }).click()
  const box = form.locator('[data-part="field"]', { has: page.getByLabel('Name', { exact: true }) }).locator('[data-cl-message]') // has: relative to the field
  await expect(box).toHaveText('Enter your name')
  await expect(box).toBeVisible()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription('Enter your name')
  await expect(form.locator('[data-part="field"] [role="alert"]')).toHaveCount(0) // one message, said once (the focus move reads it)
  await expect(form.locator('[data-part="field"] :is([data-part="error"], [data-cl-message]):visible')).toHaveCount(1) // the engine's box only
  const [color, danger] = await box.evaluate((el) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--ui-danger)'
    el.after(probe)
    const out = [getComputedStyle(el).color, getComputedStyle(probe).color]
    probe.remove()
    return out
  })
  expect(color).toBe(danger)
  await name.fill('Ada')
  await expect(box).toBeHidden()
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
})

test('progress (#910): an indeterminate bar moves (CSS and Tailwind), and under reduced motion shows a still striped fill', async ({ page }) => {
  // The registry demo's "Loading" bar, and both twins on the parity page.
  const bars = [['/components/progress', '[data-part="progress"]:not([value])'], ['/view/tailwind-parity', '[data-pair="progress-indeterminate"] progress']] as const
  for (const [path, selector] of bars) {
    await page.goto(path)
    for (const bar of await page.locator(selector).all()) {
      expect(await bar.evaluate((el) => el.getAnimations().some((a) => a.playState === 'running')), path).toBe(true)
      // Something moves on screen: the bar looks different a moment later (an empty track doesn't).
      const before = await bar.screenshot()
      await page.waitForTimeout(300)
      expect((await bar.screenshot()).equals(before), path).toBe(false)
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [path, selector] of bars) {
    await page.goto(path)
    for (const bar of await page.locator(selector).all()) {
      expect(await bar.evaluate((el) => el.getAnimations().length), path).toBe(0)
      expect(await bar.evaluate((el) => getComputedStyle(el).backgroundImage), path).toContain('repeating-linear-gradient')
    }
  }
})

test('#863·4: a bottom sheet scrolls by touch (touch-action stays auto on it); its handle takes the drag', async ({ page }) => {
  await page.goto('/components/sheet')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('#sheet-drawer') }).first().waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Open the drawer' }).click()
  const sheet = page.locator('#sheet-drawer')
  await expect(sheet).toBeVisible()
  expect(await sheet.evaluate((el) => [el.getAttribute('data-swipe'), getComputedStyle(el).touchAction])).toEqual(['y', 'auto'])
  expect(await sheet.locator('[data-part="sheet-handle"]').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none')
  // A finger can hit it: 10 px above or below the 4 px bar, and 20 px beside it, is still the handle (at least 24 px, WCAG 2.5.8)
  expect(await sheet.locator('[data-part="sheet-handle"]').evaluate((el) => {
    const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
    return [[x, y - 10], [x, y + 6], [b.left - 12, y]].map(([px, py]) => document.elementFromPoint(px!, py!) === el)
  })).toEqual([true, true, true])
})

test('tree view (#1218): levels and closed groups set; arrows open, close and move; a letter jumps; Enter picks', async ({ page }) => {
  await page.goto('/components/tree')
  const tree = page.getByRole('tree', { name: 'Files' })
  await page.locator('cl-island[data-cl-ready]', { has: tree }).first().waitFor({ state: 'attached' })
  const item = (name: string) => tree.locator('[data-part="tree-label"]', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) }).locator('..')
  await expect(item('button.tscl')).toBeHidden() // inside a closed folder
  await expect(item('components')).toHaveAttribute('aria-level', '2')
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1) // one Tab stop: the first item
  await expect(item('src')).toHaveAttribute('tabindex', '0')
  await item('src').focus()
  await page.keyboard.press('ArrowDown')
  await expect(item('components')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(item('components')).toHaveAttribute('aria-expanded', 'true')
  await expect(item('button.tscl')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(item('button.tscl')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(item('components')).toBeFocused()
  await page.keyboard.press('p')
  await expect(item('public')).toBeFocused()
  await page.keyboard.press('End')
  await expect(item('package.json')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(item('package.json')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Opened package.json')).toBeVisible()
  await item('src').locator('[data-part="tree-label"]').first().click() // a click on a parent closes it
  await expect(item('src')).toHaveAttribute('aria-expanded', 'false')
  await expect(item('app.ts')).toBeHidden()
})

test('carousel (#1219): next, previous and dots scroll the track to a slide; the dot in view is current; the ends disable', async ({ page }) => {
  await page.goto('/components/carousel')
  const carousel = page.getByRole('region', { name: 'What people say' })
  await page.locator('cl-island[data-cl-ready]', { has: carousel }).first().waitFor({ state: 'attached' })
  const prev = carousel.getByRole('button', { name: 'Previous slide' })
  const next = carousel.getByRole('button', { name: 'Next slide' })
  const dot = (n: number) => carousel.getByRole('button', { name: `Slide ${n}` })
  await expect(prev).toBeDisabled()
  await expect(dot(1)).toHaveAttribute('aria-current', 'true')
  await expect(carousel.getByRole('group', { name: '1 of 3' })).toBeVisible()
  await next.click()
  await expect(dot(2)).toHaveAttribute('aria-current', 'true')
  await expect(dot(1)).not.toHaveAttribute('aria-current', 'true')
  await dot(3).click()
  await expect(dot(3)).toHaveAttribute('aria-current', 'true')
  await expect(next).toBeDisabled()
  await expect(carousel.getByRole('group', { name: '3 of 3' })).toBeInViewport()
  await prev.click()
  await expect(dot(2)).toHaveAttribute('aria-current', 'true')
})

test.describe('carousel without JavaScript (#1219)', () => {
  test.use({ javaScriptEnabled: false })
  test('the slides scroll and snap; the buttons, which need JavaScript, are hidden', async ({ page }) => {
    await page.goto('/components/carousel')
    const track = page.locator('#quotes-track')
    await expect(track).toBeVisible()
    await expect(track).toHaveCSS('scroll-snap-type', 'x mandatory')
    await expect(page.getByRole('button', { name: 'Next slide' })).toBeHidden()
  })
})

test('stepper (#1219): follows form() steps; complete, current and upcoming, each said in words', async ({ page }) => {
  await page.goto('/components/stepper')
  const steps = page.getByRole('list', { name: 'Checkout' })
  await page.locator('cl-island[data-cl-ready]', { has: steps }).first().waitFor({ state: 'attached' })
  const step = (name: string) => steps.getByRole('listitem').filter({ hasText: name })
  await expect(step('Contact')).toHaveAttribute('aria-current', 'step')
  await expect(step('Shipping')).toContainText('not started')
  // only the current step's fields show: a step's own display rule mustn't override hidden (#2146)
  const shown = () => page.locator('form.demo fieldset[data-cl-step]').evaluateAll((els) => els.filter((el) => el.checkVisibility()).map((el) => el.id))
  await expect.poll(shown).toEqual(['order-contact'])
  await page.getByLabel('Name').fill('Ada')
  await page.getByLabel('Email').fill('ada@example.com')
  await page.getByRole('button', { name: 'Next' }).first().click()
  await expect(step('Shipping')).toHaveAttribute('aria-current', 'step')
  await expect.poll(shown).toEqual(['order-shipping'])
  await expect(step('Contact')).toHaveAttribute('data-state', 'complete')
  await expect(step('Contact')).toContainText('complete')
  await expect(step('Contact').locator('[data-part="stepper-marker"]')).toHaveText('✓')
})

// #2146: the forms engine keeps a hidden step hidden under a page's own display rule, as an app's stylesheet might set
// (this site has no reset that hides [hidden] for it)
test('stepper: a step stays hidden under fieldset { display: grid } from the page', async ({ page }) => {
  await page.goto('/components/stepper')
  const steps = page.getByRole('list', { name: 'Checkout' })
  await page.locator('cl-island[data-cl-ready]', { has: steps }).first().waitFor({ state: 'attached' })
  await page.addStyleTag({ content: 'fieldset { display: grid }' })
  const shown = () => page.locator('form.demo fieldset[data-cl-step]').evaluateAll((els) => els.filter((el) => el.checkVisibility()).map((el) => el.id))
  await expect.poll(shown).toEqual(['order-contact'])
})

test('#1194 #1195 a component page says when to use it, what to pick instead, and its keys', async ({ page }) => {
  await page.goto('/components/menu')
  await expect(page.getByRole('heading', { name: 'When to use', level: 2 })).toBeVisible()
  await expect(page.locator('.when-to-use .uses li')).toHaveCount(3)
  await expect(page.locator('.when-to-use').getByRole('link', { name: 'Context menu' })).toHaveAttribute('href', '/components/context-menu')
  await expect(page.getByRole('heading', { name: 'Keyboard', level: 2 })).toBeVisible()
  await expect(page.locator('table.keys tbody tr')).toHaveCount(6)
  await expect(page.locator('table.keys')).toContainText('Escape')
  await page.goto('/components/tree')
  await expect(page.getByRole('heading', { name: 'When to use', level: 2 })).toBeVisible()
  await expect(page.locator('table.keys tbody tr')).toHaveCount(6)
})
