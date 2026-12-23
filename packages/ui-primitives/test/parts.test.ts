// @vitest-environment happy-dom
// #465 parts, native-first: the server renders the platform's own elements and attributes (dialog with command
// invokers, popover with anchor positioning, details name), so they work without JavaScript; ARIA and state attributes
// are in the HTML. Form controls are small islands (@model).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from 'clarusjs/compiler'
import { expect, test } from 'vitest'

const part = (name: string) => readFileSync(resolve(import.meta.dirname, '../src', `${name}.tscl`), 'utf8')
// The HTML without what clarusjs adds for itself: scope classes, island wrappers, markers.
const unscoped = (html: string) => html.replace(/ class="cl-c-[\w-]+"/g, '').replace(/ cl-c-[\w-]+(?=[" ])/g, '')
  .replace(/<\/?cl-island[^>]*>/g, '').replace(/<!--[^>]*-->/g, '').replace(/ data-cl-[\w-]+="[^"]*"/g, '')
  .replace(/>\s+/g, '>').replace(/\s+</g, '<')
const clarus = (path: string) => pathToFileURL(resolve(import.meta.dirname, '../node_modules/clarusjs/src', path)).href
const runtime = clarus('runtime/server.ts')
async function render(name: string, props: Record<string, unknown>, slots?: Record<string, string>): Promise<string> {
  const { code, stateful } = compile(part(name), { file: `${name}.tscl`, target: 'server', clientUrl: `/${name}.js`, collapseWhitespace: true })
  const mod = await import(`data:text/javascript,${encodeURIComponent(code.replaceAll("'clarusjs/runtime/server'", `'${runtime}'`).replaceAll("'clarusjs/fetch'", `'${clarus('fetch/index.ts')}'`).replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`).replaceAll("'@clarusjs/ui-primitives'", `'${pathToFileURL(resolve(import.meta.dirname, '../src/index.ts')).href}'`).replace(/from '\.\/([\w-]+)\.ts'/g, (_, f) => `from '${pathToFileURL(resolve(import.meta.dirname, '../src', `${f}.ts`)).href}'`))}`)
  void stateful
  return unscoped(await mod.render(props, slots))
}
const statefulOf = (name: string) => compile(part(name), { file: `${name}.tscl`, target: 'client' }).stateful

test('dialog: a native <dialog>, labelled by its title; its trigger and close are command invokers (no JavaScript)', async () => {
  const html = await render('dialog', { id: 'd' }, { title: 'Delete file?', default: '<p>Gone for good.</p>' })
  expect(html).toBe('<dialog id="d" aria-labelledby="d-title" closedby="any" data-part="dialog"><h2 id="d-title" data-part="title">Delete file?</h2><p>Gone for good.</p></dialog>')
  expect(await render('dialog-trigger', { target: 'd' }, { default: 'Delete' })).toBe('<button type="button" commandfor="d" command="show-modal" aria-haspopup="dialog" data-part="trigger">Delete</button>')
  expect(await render('dialog-close', { target: 'd' }, { default: 'Cancel' })).toBe('<button type="button" commandfor="d" command="close" data-part="close">Cancel</button>')
  expect(await render('dialog', { id: 'd', dismissible: false }, { title: 't' })).toContain('closedby="closerequest"')
  for (const p of ['dialog', 'dialog-trigger', 'dialog-close']) expect(statefulOf(p)).toBe(false) // nothing ships
})

test('popover: the popover attribute, anchored to its trigger with CSS anchor positioning; side and align as data-', async () => {
  const pop = await render('popover', { id: 'p', side: 'top', align: 'start' }, { default: 'Hi' })
  expect(pop).toBe('<div id="p" popover="auto" data-part="popover" data-side="top" data-align="start" style="position-anchor: --p; position-area: top span-x-end; position-try-fallbacks: flip-block, flip-inline">Hi</div>')
  expect(await render('popover-trigger', { target: 'p' }, { default: 'Open' })).toBe('<button type="button" popovertarget="p" style="anchor-name: --p" data-part="trigger">Open</button>')
  expect(await render('popover', { id: 'p' }, { default: 'x' })).toContain('position-area: bottom;')
  expect(statefulOf('popover')).toBe(false)
})

test('accordion item: <details>, one open at a time in a named group', async () => {
  const html = await render('accordion-item', { group: 'faq', open: true }, { trigger: 'Why?', default: 'Because.' })
  expect(html).toBe('<details name="faq" open data-part="accordion-item"><summary data-part="trigger">Why?<span data-part="accordion-icon" aria-hidden="true"></span></summary><div data-part="panel">Because.</div></details>')
  expect(await render('accordion-item', {}, { trigger: 'a', default: 'b' })).toBe('<details data-part="accordion-item"><summary data-part="trigger">a<span data-part="accordion-icon" aria-hidden="true"></span></summary><div data-part="panel">b</div></details>')
})

test('switch and checkbox: native inputs in a label, state as data- attributes, two-way with [(checked)] (islands)', async () => {
  const sw = await render('switch', { label: 'Wi-Fi', checked: true, name: 'wifi' })
  expect(sw).toMatch(/<label data-part="switch" data-checked=""><input type="checkbox" role="switch" name="wifi" checked[^>]*><span data-part="label">Wi-Fi<\/span><\/label>/)
  const cb = await render('checkbox', { label: 'Terms', disabled: true })
  expect(cb).toMatch(/<label data-part="checkbox" data-state="unchecked" data-disabled=""><input type="checkbox" disabled[^>]*><span data-part="checkbox-indicator" aria-hidden="true"><\/span><span data-part="label">Terms<\/span><\/label>/)
  // L1: the indicator slot takes an icon of the user's (drawn over the box while checked)
  expect(await render('checkbox', { label: 'Star', checked: true }, { indicator: '<svg class="star"></svg>' })).toContain('<span data-part="checkbox-indicator" aria-hidden="true"><svg class="star"></svg></span>')
  // #1242: data-state names the checkbox's three states; mixed has no attribute (only the .indeterminate property)
  expect(await render('checkbox', { label: 'All', checked: true })).toContain('data-state="checked"')
  const mixed = await render('checkbox', { label: 'All', indeterminate: true })
  expect(mixed).toMatch(/^<label data-part="checkbox" data-state="indeterminate"><input type="checkbox">/)
  expect(statefulOf('switch')).toBe(true)
})

test('field: label, control, description and error wired by id; the error shows once touched (or [show])', async () => {
  const quiet = await render('field', { id: 'email', label: 'Email', description: 'We never share it.', error: 'Required' })
  expect(quiet).toContain('<label for="email" data-part="label">Email</label>')
  expect(quiet).toMatch(/<input id="email" type="text"[^>]* aria-describedby="email-description"/)
  expect(quiet).not.toContain('Required') // not touched yet
  const shown = await render('field', { id: 'email', label: 'Email', error: 'Required', show: true })
  expect(shown).toContain('data-invalid')
  expect(shown).toMatch(/aria-invalid="true"/)
  expect(shown).toMatch(/aria-describedby="email-error"/)
  expect(shown).toContain('<p id="email-error" data-part="error" role="alert">Required</p>')
})

test('#1761 field: a message box for the forms engine ([data-cl-message] in a [data-cl-field]), empty and hidden, never an alert', async () => {
  const html = await render('field', { id: 'email', label: 'Email' })
  expect(html).toMatch(/<div data-part="field"[^>]* data-cl-field/)
  expect(html).toMatch(/<p id="email-message"[^>]* data-cl-message hidden><\/p>/)
  expect(html.match(/data-part="error"/g)).toBeNull() // one error part at most: the [error] one, shown only when set
  expect(html).not.toContain('role="alert"')
})

test('field: autocomplete and inputmode reach the input (card numbers: autofill and a number pad), and are left out when unset', async () => {
  const card = await render('field', { id: 'card', label: 'Card number', autocomplete: 'cc-number', inputmode: 'numeric' })
  expect(card).toMatch(/<input id="card"[^>]* autocomplete="cc-number" inputmode="numeric"/)
  const plain = await render('field', { id: 'email', label: 'Email' })
  expect(plain).not.toMatch(/autocomplete|inputmode/)
})

test('#1217 OTP field: one native input for one-time codes over a box per digit, which screen readers skip', async () => {
  const html = await render('otp-field', { id: 'code', label: 'Verification code', name: 'code', length: 4, value: '12' })
  expect(html).toBe('<div data-part="otp-field"><label for="code" data-part="label">Verification code</label><div data-part="otp-control">'
    + '<div data-part="otp-cells" aria-hidden="true"><span data-part="otp-cell" data-filled="">1</span><span data-part="otp-cell" data-filled="">2</span>'
    + '<span data-part="otp-cell"></span><span data-part="otp-cell"></span></div>'
    + '<input id="code" data-part="otp-input" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4}" spellcheck="false" name="code" value="12"></div></div>')
  expect(await render('otp-field', { id: 'c', label: 'Code', disabled: true })).toMatch(/^<div data-part="otp-field" data-disabled="">[\s\S]*pattern="\[0-9\]\{6\}"[^>]* disabled/)
  expect(statefulOf('otp-field')).toBe(true)
})

test('#1216 slider: native range inputs (one, or two for a range) in a labelled group; the fill\'s ends as CSS variables', async () => {
  const one = await render('slider', { id: 'vol', label: 'Volume', name: 'vol', value: 30 })
  expect(one).toBe('<div data-part="slider-root" role="group" aria-labelledby="vol-label" style="--ui-slider-lo: 0%; --ui-slider-hi: 30.00%">'
    + '<label id="vol-label" for="vol" data-part="label">Volume</label><div data-part="slider-track"><div data-part="slider-range"></div>'
    + '<input type="range" data-part="slider-thumb" id="vol" min="0" max="100" step="1" name="vol" value="30"></div></div>')
  const two = await render('slider', { id: 'p', label: 'Price', min: 0, max: 200, range: [50, 150], readout: true, marks: [0, 100, 200], format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }, name: 'price' })
  expect(two).toContain('data-range="" style="--ui-slider-lo: 25.00%; --ui-slider-hi: 75.00%"')
  expect(two).toContain('<output for="p" data-part="slider-value" aria-hidden="true">€50 – €150</output>')
  expect(two.match(/<input type="range"[^>]*>/g)).toEqual([
    '<input type="range" data-part="slider-thumb" id="p" aria-label="Minimum" min="0" max="200" step="1" name="price" aria-valuetext="€50" value="50">',
    '<input type="range" data-part="slider-thumb" aria-label="Maximum" min="0" max="200" step="1" name="price" aria-valuetext="€150" value="150">',
  ])
  expect(two).toContain('<div data-part="slider-marks" aria-hidden="true"><span data-part="slider-mark" style="--ui-slider-mark: 0.00%">€0</span><span data-part="slider-mark" data-active="" style="--ui-slider-mark: 50.00%">€100</span>')
  expect(await render('slider', { id: 'd', label: 'D', disabled: true })).toMatch(/^<div data-part="slider-root"[^>]* data-disabled=""[\s\S]* disabled/)
  expect(statefulOf('slider')).toBe(true)
})

test('#1213 listbox: role="listbox" with options in labelled groups; one Tab stop naming its active option; an island', async () => {
  const options = [
    { value: 'new', label: 'New file', group: 'File' },
    { value: 'open', label: 'Open…', group: 'File', description: 'From disk', disabled: true },
    { value: 'help', label: 'Help' },
  ]
  const html = await render('listbox', { id: 'cmd', label: 'Commands', options, value: 'help' })
  expect(html).toBe('<div data-part="listbox-root"><div id="cmd" role="listbox" aria-label="Commands" tabindex="0" aria-activedescendant="cmd-help" data-part="listbox">'
    + '<div role="group" aria-labelledby="cmd-group-0" data-part="listbox-group"><div role="presentation" id="cmd-group-0" data-part="listbox-group-label">File</div>'
    + '<div id="cmd-new" role="option" aria-selected="false" data-part="option">New file</div>'
    + '<div id="cmd-open" role="option" aria-selected="false" aria-disabled="true" aria-describedby="cmd-open-description" data-disabled="" data-part="option">Open…<span id="cmd-open-description" data-part="option-description">From disk</span></div></div>'
    + '<div role="presentation" data-part="listbox-group"><div id="cmd-help" role="option" aria-selected="true" data-highlighted="" data-part="option">Help</div></div>'
    + '</div><p role="status" data-part="status"></p><div data-part="listbox-empty" hidden></div></div>')
  // Driven from an input: the list isn't a Tab stop; multiple; a query no option matches says so
  const driven = await render('listbox', { id: 'l', label: 'L', options, input: 'q', multiple: true, query: 'zzz', empty: 'Nothing found' })
  expect(driven).toContain('<div id="l" role="listbox" aria-label="L" aria-multiselectable="true" data-part="listbox"></div><p role="status" data-part="status">Nothing found</p>')
  expect(statefulOf('listbox')).toBe(true)
})

test('every part type-checks and lints clean (clarusjs check --strict, as a project of them)', async () => {
  const { check } = await import(pathToFileURL(resolve(import.meta.dirname, '../node_modules/clarusjs/src/cli/check.ts')).href)
  const { cpSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const root = mkdtempSync(resolve(tmpdir(), 'ui-parts-'))
  mkdirSync(resolve(root, 'src/components'), { recursive: true })
  writeFileSync(resolve(root, 'package.json'), '{}')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../node_modules/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction') // the combobox imports clarusjs/fetch
  mkdirSync(resolve(root, 'node_modules/@clarusjs'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/ui-primitives'), 'junction') // tabs import its behaviours
  // The parts, and the modules they import beside them (context keys, date-segments.ts)
  for (const f of readdirSync(resolve(import.meta.dirname, '../src')).filter((f: string) => /\.(tscl|ts)$/.test(f))) {
    cpSync(resolve(import.meta.dirname, '../src', f), resolve(root, 'src/components', f))
  }
  const typescript = resolve(import.meta.dirname, '../node_modules/typescript')
  const result = check({ root, typescript, strict: true })
  expect(result.diagnostics).toEqual([])
}, 60_000)

test('select: a native <select> (customizable with appearance: base-select where supported), labelled, [(value)]', async () => {
  const options = [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium', disabled: true }]
  const html = await render('select', { id: 'size', label: 'Size', options, value: 's', placeholder: 'Pick a size' })
  expect(html).toContain('<label for="size" data-part="label">Size</label>')
  expect(html).toMatch(/<select id="size"[^>]*data-part="control"/)
  expect(html).toContain('<option disabled value="">Pick a size</option>')
  expect(html).toContain('<option data-part="option" value="s" selected>Small</option>')
  expect(html).toContain('<option disabled data-part="option" value="m">Medium</option>')
  expect(statefulOf('select')).toBe(true)
  expect(compile(part('select'), { file: 'select.tscl', target: 'client' }).css).toContain('base-select')
})

test('#1245 combobox: an option without a description or disabled renders as before', async () => {
  const html = await render('combobox', { id: 'c', label: 'Fruit', options: [{ value: 'a', label: 'Apple' }] })
  expect(html).toContain('<li id="c-a" role="option" aria-selected="false" data-highlighted="" data-part="option">Apple</li>')
})

test('combobox: headless, data-part on each element and data-highlighted on the active option', async () => {
  const html = await render('combobox', { id: 'c', label: 'Fruit', options: [{ value: 'a', label: 'Apple' }] })
  for (const p of ['combobox', 'label', 'control', 'input', 'listbox', 'option', 'status']) expect(html).toContain(`data-part="${p}"`)
  expect(html).toContain('role="combobox"')
})

// A page made of several parts: every module written to a temp folder, its ./x.tscl imports pointing at the others.
async function renderPage(page: string, parts: string[]): Promise<string> {
  const { mkdirSync, mkdtempSync, writeFileSync } = await import('node:fs')
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, '.tmp/page-'))
  const fix = (code: string) => code.replaceAll("'clarusjs/runtime/server'", `'${runtime}'`).replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`)
    .replaceAll("'@clarusjs/ui-primitives'", `'${pathToFileURL(resolve(import.meta.dirname, '../src/index.ts')).href}'`)
    .replace(/from '\.\/([\w-]+)\.tscl'/g, (_, f) => `from './${f}.mjs'`)
    .replace(/from '\.\/([\w-]+)\.ts'/g, (_, f) => `from '${pathToFileURL(resolve(import.meta.dirname, '../src', `${f}.ts`)).href}'`) // a part's own modules (context keys)
  const server = (source: string, file: string) => compile(source, { file, target: 'server', clientUrl: `/${file}.js`, collapseWhitespace: true }).code
  for (const name of parts) writeFileSync(resolve(dir, `${name}.mjs`), fix(server(part(name), `${name}.tscl`)))
  writeFileSync(resolve(dir, 'page.mjs'), fix(server(page, 'page.tscl')))
  const mod = await import(pathToFileURL(resolve(dir, 'page.mjs')).href)
  return unscoped(await mod.render({}))
}

test('tabs: Radix-shaped, on context; the server writes every ARIA attribute and hidden; only the root is an island', async () => {
  const page = `@import tabs from './tabs.tscl'
@import tabList from './tab-list.tscl'
@import tab from './tab.tscl'
@import tabPanel from './tab-panel.tscl'
<tabs id="install" label="Install" value="pnpm">
  <tabList><tab value="npm">npm</tab><tab value="pnpm">pnpm</tab></tabList>
  <tabPanel value="npm">a</tabPanel><tabPanel value="pnpm">b</tabPanel>
</tabs>
`
  const tab = (v: string, on: boolean) => `<button type="button" role="tab" id="install-tab-${v}" aria-controls="install-panel-${v}" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-value="${v}" data-part="tab">${v}</button>`
  const panel = (v: string, text: string, on: boolean) => `<div role="tabpanel" id="install-panel-${v}" aria-labelledby="install-tab-${v}" tabindex="0"${on ? '' : ' hidden'} data-part="panel">${text}</div>`
  expect(await renderPage(page, ['tabs', 'tab-list', 'tab', 'tab-panel'])).toBe('<div data-part="tabs"><div role="tablist" aria-label="Install" data-part="list">'
    + tab('npm', false) + tab('pnpm', true) + '</div>' + panel('npm', 'a', false) + panel('pnpm', 'b', true) + '</div>')
  expect(statefulOf('tabs')).toBe(true)
  for (const p of ['tab-list', 'tab', 'tab-panel']) expect(statefulOf(p)).toBe(false)
})

test('tabs: orientation="vertical" marks the tab list vertical (arrow keys go up and down); horizontal adds nothing', async () => {
  const page = (o: string) => `@import tabs from './tabs.tscl'
@import tabList from './tab-list.tscl'
@import tab from './tab.tscl'
<tabs id="side" label="Side" value="a"${o}><tabList><tab value="a">a</tab></tabList></tabs>
`
  expect(await renderPage(page(' orientation="vertical"'), ['tabs', 'tab-list', 'tab'])).toContain('<div role="tablist" aria-label="Side" aria-orientation="vertical" data-part="list">')
  expect(await renderPage(page(''), ['tabs', 'tab-list', 'tab'])).toContain('<div role="tablist" aria-label="Side" data-part="list">')
})

test('radio group: native radios in a fieldset, named and checked from context; only the group is an island', async () => {
  const page = `@import radioGroup from './radio-group.tscl'
@import radio from './radio.tscl'
<radioGroup name="size" label="Size" value="m">
  <radio value="s" label="Small" /><radio value="m" label="Medium" /><radio value="l" label="Large" [disabled]="true" />
</radioGroup>
`
  const radio = (v: string, label: string, on: boolean, off = false) => `<label data-part="radio"${on ? ' data-checked=""' : ''}${off ? ' data-disabled=""' : ''}><input type="radio" name="size"${off ? ' disabled' : ''} value="${v}"${on ? ' checked' : ''}><span data-part="label">${label}</span></label>`
  expect(await renderPage(page, ['radio-group', 'radio'])).toBe('<fieldset data-part="radio-group"><legend data-part="legend">Size</legend>'
    + radio('s', 'Small', false) + radio('m', 'Medium', true) + radio('l', 'Large', false, true) + '</fieldset>')
  expect(statefulOf('radio-group')).toBe(true)
  expect(statefulOf('radio')).toBe(false)
})

test('tooltip: popover="hint" anchored to its trigger, which describes itself by it; the trigger is a small island', async () => {
  expect(await render('tooltip', { id: 't' }, { default: 'Copy the link' })).toBe('<div id="t" popover="hint" role="tooltip" data-part="tooltip" data-side="top" style="position-anchor: --t; position-area: top; position-try-fallbacks: flip-block, flip-inline">Copy the link</div>')
  expect(await render('tooltip-trigger', { target: 't' }, { default: 'Copy' })).toBe('<button type="button" interestfor="t" aria-describedby="t" style="anchor-name: --t" data-part="trigger">Copy</button>')
  expect(await render('tooltip-trigger', { target: 't', type: 'submit' }, { default: 'Save' })).toMatch(/^<button type="submit" /) // #1256
  expect(statefulOf('tooltip')).toBe(false)
  expect(statefulOf('tooltip-trigger')).toBe(true)
})

test('menu: a popover list of menu items opened by its trigger, named from context; only the root is an island', async () => {
  const page = `@import menu from './menu.tscl'
@import menuTrigger from './menu-trigger.tscl'
@import menuList from './menu-list.tscl'
@import menuItem from './menu-item.tscl'
<menu id="file">
  <menuTrigger>File</menuTrigger>
  <menuList><menuItem value="new">New</menuItem><menuItem value="open" [disabled]="true">Open…</menuItem></menuList>
</menu>
`
  expect(await renderPage(page, ['menu', 'menu-trigger', 'menu-list', 'menu-item'])).toBe('<div data-part="menu">'
    + '<button type="button" id="file-trigger" popovertarget="file-list" aria-haspopup="menu" aria-controls="file-list" aria-expanded="false" style="anchor-name: --file" data-part="trigger">File</button>'
    + '<div id="file-list" popover="auto" role="menu" aria-labelledby="file-trigger" style="position-anchor: --file; position-area: bottom span-x-end; position-try-fallbacks: flip-block, flip-inline" data-part="menu-list">'
    + '<button type="button" role="menuitem" tabindex="-1" data-value="new" data-menu="file" data-part="menu-item">New</button>'
    + '<button type="button" role="menuitem" tabindex="-1" data-value="open" data-menu="file" aria-disabled="true" data-part="menu-item">Open…</button>'
    + '</div></div>')
  expect(statefulOf('menu')).toBe(true)
  for (const p of ['menu-trigger', 'menu-list', 'menu-item']) expect(statefulOf(p)).toBe(false)
})

test('toggle: a button with aria-pressed and data-state, bound with [(pressed)]; a small island', async () => {
  expect(await render('toggle', { pressed: true }, { default: 'Bold' })).toBe('<button type="button" aria-pressed="true" data-state="on" data-part="toggle">Bold</button>')
  expect(await render('toggle', {}, { default: 'Bold' })).toContain('aria-pressed="false" data-state="off"')
  expect(statefulOf('toggle')).toBe(true)
})

test('toggle group: a labelled group on context; the server writes each item\'s aria-pressed and one tab stop', async () => {
  const page = `@import toggleGroup from './toggle-group.tscl'
@import toggleItem from './toggle-item.tscl'

<toggleGroup label="Alignment" value="center">
  <toggleItem value="left">L</toggleItem>
  <toggleItem value="center">C</toggleItem>
  <toggleItem value="right">R</toggleItem>
</toggleGroup>
`
  const html = await renderPage(page, ['toggle-group', 'toggle-item'])
  expect(html).toMatch(/^<div role="group" aria-label="Alignment" data-part="toggle-group" data-type="single">/)
  expect(html).toContain('<button type="button" aria-pressed="false" data-state="off" tabindex="-1" data-value="left" data-part="toggle-item">L</button>')
  expect(html).toContain('<button type="button" aria-pressed="true" data-state="on" tabindex="0" data-value="center" data-part="toggle-item">C</button>')
  expect(statefulOf('toggle-group')).toBe(true)
  expect(statefulOf('toggle-item')).toBe(false)
})

test('#review: a toggle group with nothing pressed, or multiple, keeps its items tabbable before it attaches', async () => {
  const page = (attrs: string) => `@import toggleGroup from './toggle-group.tscl'
@import toggleItem from './toggle-item.tscl'

<toggleGroup label="Format" ${attrs}>
  <toggleItem value="bold">B</toggleItem>
</toggleGroup>
`
  expect(await renderPage(page(''), ['toggle-group', 'toggle-item'])).toContain('tabindex="0"')
  expect(await renderPage(page('type="multiple"'), ['toggle-group', 'toggle-item'])).toContain('tabindex="0"')
})

test('sidebar: a labelled <nav> that is a popover on phones; data-state from [collapsed]; no script of its own', async () => {
  expect(await render('sidebar', { id: 'app-nav' }, { default: '<a href="/">Home</a>' }))
    .toBe('<nav id="app-nav" aria-label="Sidebar" popover="auto" data-part="sidebar" data-state="open"><a href="/">Home</a></nav>')
  expect(await render('sidebar', { id: 'app-nav', label: 'Main', collapsed: true }, { default: '' })).toContain('aria-label="Main" popover="auto" data-part="sidebar" data-state="collapsed"')
  expect(statefulOf('sidebar')).toBe(false)
})

test('sidebar trigger: a button naming the sidebar it controls; a small island', async () => {
  expect(await render('sidebar-trigger', { target: 'app-nav' }, { default: 'Menu' })).toContain('aria-controls="app-nav"')
  expect(statefulOf('sidebar-trigger')).toBe(true)
})

test('#review: the sidebar trigger is a popover invoker with aria-expanded', async () => {
  expect(await render('sidebar-trigger', { target: 'app-nav' }, { default: 'Menu' })).toBe('<button type="button" aria-controls="app-nav" popovertarget="app-nav" aria-expanded="true" data-part="sidebar-trigger">Menu</button>')
})

test('toast region: each slot renders into a <template> the region clones per toast', async () => {
  const html = await render('toast-region', {}, { toast: '<div class="mine">x</div>', error: '<div class="err">e</div>' })
  expect(html).toContain('<template data-type="toast"><div class="mine">x</div></template>')
  expect(html).toContain('<template data-type="error"><div class="err">e</div></template>')
  expect(html).toContain('<template data-type="success"></template>')
})

test('toast-region: named "Notifications", or by [label] (two regions on one page need different names)', async () => {
  expect(await render('toast-region', {})).toContain('aria-label="Notifications"')
  expect(await render('toast-region', { label: 'Sign-in messages' })).toContain('aria-label="Sign-in messages"')
})

test('chip input: typed values as chips, each with a remove button; a hidden input per value for forms; [(values)]', async () => {
  const html = await render('chip-input', { id: 'tags', label: 'Tags', name: 'tag', values: ['css', 'html'] })
  expect(html).toContain('<label for="tags-input" data-part="label">Tags</label>')
  expect(html).toMatch(/<span data-part="chip">css<button type="button" aria-label="Remove css"/)
  expect(html).toMatch(/<input type="hidden" name="tag" value="html"/)
  expect(html).toMatch(/<input id="tags-input"[^>]*data-part="input"/)
  expect(html).toMatch(/aria-describedby="tags-hint"/)
  expect(statefulOf('chip-input')).toBe(true)
})

test('#673 number field: a native number input between − and + (out of the tab order), min/max/step, the value; with format, a formatted reading', async () => {
  const html = await render('number-field', { id: 'qty', label: 'Quantity', name: 'qty', min: 0, max: 10, step: 2, value: 4 })
  expect(html).toMatch(/<label for="qty" data-part="label">Quantity<\/label>/)
  expect(html).toMatch(/<button type="button" data-part="decrement" aria-label="Decrease Quantity" tabindex="-1"/)
  expect(html).toMatch(/<input id="qty" type="number"[^>]* min="0" max="10" step="2"[^>]* name="qty"[^>]* value="4"/)
  expect(html).toMatch(/data-part="increment" aria-label="Increase Quantity" tabindex="-1"/)
  expect(html).not.toContain('<output')
  // At a bound, the button that would cross it is disabled
  expect(await render('number-field', { id: 'q', label: 'Q', min: 0, value: 0 })).toMatch(/data-part="decrement"[^>]* disabled/)
  // With format: the value in the locale's form, read out as the input's aria-valuetext too
  const priced = await render('number-field', { id: 'price', label: 'Price', value: 1234.5, format: { style: 'currency', currency: 'EUR' }, locale: 'de-DE' })
  expect(priced).toMatch(/aria-valuetext="1\.234,50\s€"/)
  expect(priced).toMatch(/<output for="price" data-part="value" aria-hidden="true">1\.234,50\s€<\/output>/)
  // No value: an empty field, with its placeholder when given
  expect(await render('number-field', { id: 'e', label: 'E' })).toMatch(/<input id="e" type="number"(?![^>]*value=)(?![^>]*placeholder=)/)
  expect(await render('number-field', { id: 'e', label: 'E', placeholder: '2' })).toMatch(/<input id="e" type="number"[^>]* placeholder="2"/)
  expect(statefulOf('number-field')).toBe(true)
})

test('#674 checkbox group: native checkboxes in a fieldset, one name, checked from the group\'s value; an optional "all" box checked when every one is', async () => {
  const page = (value: string, all = 'All toppings') => `@import checkboxGroup from './checkbox-group.tscl'
@import checkboxItem from './checkbox-item.tscl'
<checkboxGroup name="topping" label="Toppings" [value]="${value}" all="${all}" [allValues]="['cheese', 'ham']">
  <checkboxItem value="cheese" label="Cheese" /><checkboxItem value="ham" label="Ham" /><checkboxItem value="olive" label="Olives" [disabled]="true" />
</checkboxGroup>
`
  const item = (v: string, label: string, on: boolean, off = false) => `<label data-part="checkbox"${on ? ' data-checked=""' : ''}${off ? ' data-disabled=""' : ''}><input type="checkbox" name="topping"${off ? ' disabled' : ''} value="${v}"${on ? ' checked' : ''}><span data-part="label">${label}</span></label>`
  const all = (on: boolean, mixed: boolean) => `<label data-part="checkbox" data-all=""${on ? ' data-checked=""' : ''}${mixed ? ' data-indeterminate=""' : ''}><input type="checkbox"${on ? ' checked' : ''}><span data-part="label">All toppings</span></label>`
  const html = await renderPage(page("['ham']"), ['checkbox-group', 'checkbox-item'])
  expect(html).toBe('<fieldset data-part="checkbox-group"><legend data-part="legend">Toppings</legend>' + all(false, true)
    + item('cheese', 'Cheese', false) + item('ham', 'Ham', true) + item('olive', 'Olives', false, true) + '</fieldset>')
  // Every one in allValues checked: "all" is checked (the disabled olives aren't in it)
  expect(await renderPage(page("['cheese', 'ham']"), ['checkbox-group', 'checkbox-item'])).toContain(all(true, false))
  // None: neither checked nor mixed; and without [all], no box for it
  expect(await renderPage(page('[]'), ['checkbox-group', 'checkbox-item'])).toContain(all(false, false))
  expect(await renderPage(page("['ham']", ''), ['checkbox-group', 'checkbox-item'])).not.toContain('data-all')
  expect(statefulOf('checkbox-group')).toBe(true)
  expect(statefulOf('checkbox-item')).toBe(false)
})

test('#675 fieldset: a native fieldset and legend (disabled disables every control inside it); a description; no JavaScript', async () => {
  expect(await render('fieldset', { legend: 'Shipping address' }, { default: '<input name="street">' })).toBe(
    '<fieldset data-part="fieldset"><legend data-part="legend">Shipping address</legend><input name="street"></fieldset>')
  const off = await render('fieldset', { legend: 'Billing', description: 'As on your card.', disabled: true, id: 'bill' }, { default: '<input>' })
  expect(off).toBe('<fieldset data-part="fieldset" id="bill" disabled data-disabled="" aria-describedby="bill-description"><legend data-part="legend">Billing</legend>'
    + '<p id="bill-description" data-part="description">As on your card.</p><input></fieldset>')
  expect(statefulOf('fieldset')).toBe(false) // validity rolls up in CSS (:has([data-invalid])), disabling is the browser's
})

test('#676 toolbar: role toolbar, named and oriented, its controls one Tab stop (an island); a separator across it', async () => {
  expect(await render('toolbar', { label: 'Formatting' }, { default: '<button>B</button>' })).toBe(
    '<div role="toolbar" data-part="toolbar" aria-label="Formatting" aria-orientation="horizontal" data-orientation="horizontal"><button>B</button></div>')
  expect(await render('toolbar', { label: 'Tools', orientation: 'vertical' }, { default: '' })).toContain('aria-orientation="vertical"')
  expect(statefulOf('toolbar')).toBe(true)
  // A separator runs across the toolbar: vertical in a row of buttons
  expect(await render('toolbar-separator', {})).toBe('<div role="separator" data-part="toolbar-separator" aria-orientation="vertical"></div>')
  expect(await render('toolbar-separator', { orientation: 'horizontal' })).toContain('aria-orientation="horizontal"')
  expect(statefulOf('toolbar-separator')).toBe(false)
})

test('#677 context menu: a region holding its content and a menu list (the menu parts, by context); an island', async () => {
  const page = `@import contextMenu from './context-menu.tscl'
@import menuList from './menu-list.tscl'
@import menuItem from './menu-item.tscl'
<contextMenu id="files">
  <p tabindex="0">report.pdf</p>
  <menuList><menuItem value="open">Open</menuItem><menuItem value="delete">Delete</menuItem></menuList>
</contextMenu>
`
  const html = await renderPage(page, ['context-menu', 'menu-list', 'menu-item'])
  expect(html).toMatch(/^<div data-part="context-menu"><p tabindex="0">report\.pdf<\/p><div id="files-list" popover="auto" role="menu"/)
  expect(html).toContain('<button type="button" role="menuitem" tabindex="-1" data-value="open" data-menu="files" data-part="menu-item">Open</button>')
  expect(statefulOf('context-menu')).toBe(true)
})

test('#678 date field: a group of spinbutton segments in the locale\'s order, values from [value]; a hidden input for forms', async () => {
  const html = await render('date-field', { id: 'dob', label: 'Date of birth', name: 'dob', value: '2024-03-09' })
  expect(html).toMatch(/^<div data-part="date-field" role="group" aria-labelledby="dob-label" data-filled="">/)
  expect(html).toContain('<span id="dob-label" data-part="label">Date of birth</span>')
  const segs = [...html.matchAll(/role="spinbutton"[^>]*data-segment="(\w+)"[^>]*aria-valuenow="(\d+)"[^>]*aria-valuetext="([^"]*)"[^>]*>([^<]*)</g)].map((m) => `${m[1]}=${m[2]}:${m[3]}:${m[4]}`)
  expect(segs).toEqual(['month=3:March:03', 'day=9:9:09', 'year=2024:2024:2024'])
  expect(html).toContain('<span data-part="literal" aria-hidden="true">/</span>')
  expect(html).toContain('<input type="hidden" name="dob" value="2024-03-09">')
  // German order; an empty field shows placeholders, read as "Empty"
  const de = await render('date-field', { id: 'd', label: 'Datum', locale: 'de-DE' })
  expect([...de.matchAll(/data-segment="(\w+)"/g)].map((m) => m[1])).toEqual(['day', 'month', 'year'])
  expect(de).toMatch(/data-segment="day"[^>]*aria-valuetext="Empty"[^>]*data-placeholder=""[^>]*>dd</)
  expect(statefulOf('date-field')).toBe(true)
})

test('#679 time field: hour and minute segments (and AM/PM where the locale uses it), seconds on request; 24-hour value', async () => {
  const us = await render('time-field', { id: 't', label: 'Start', name: 'start', value: '14:05' })
  const segs = (html: string) => [...html.matchAll(/data-segment="(\w+)"[^>]*>([^<]*)</g)].map((m) => `${m[1]}=${m[2]}`)
  expect(segs(us)).toEqual(['hour=02', 'minute=05', 'dayPeriod=PM'])
  expect(us).toContain('<input type="hidden" name="start" value="14:05">')
  expect(segs(await render('time-field', { id: 't', label: 'Start', locale: 'en-GB', seconds: true, value: '09:30:15' }))).toEqual(['hour=09', 'minute=30', 'second=15'])
  expect(segs(await render('time-field', { id: 't', label: 'Start' }))).toEqual(['hour=hh', 'minute=mm', 'dayPeriod=AM'].map((s) => s.replace('AM', '--')))
  expect(statefulOf('time-field')).toBe(true)
})

test('#680 autocomplete: a text input with the combobox role (list autocomplete), its suggestions listbox closed; an island', async () => {
  const html = await render('autocomplete', { id: 'city', label: 'City', name: 'city', suggestions: ['Berlin', 'Bern'], value: 'Be' })
  expect(html).toContain('<label for="city" data-part="label">City</label>')
  expect(html).toMatch(/<input id="city" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="city-listbox"[^>]* name="city"[^>]* value="Be"/)
  expect(html).toMatch(/<ul id="city-listbox" role="listbox" aria-label="City" data-part="listbox" hidden>/)
  expect(await render('autocomplete', { id: 'c', label: 'C', inline: true })).toContain('aria-autocomplete="both"')
  expect(statefulOf('autocomplete')).toBe(true)
})

test('#681 preview card: a hint popover anchored to its trigger link (interestfor); the trigger is the small island', async () => {
  expect(await render('preview-card', { id: 'p' }, { default: '<b>clarusjs</b>' })).toBe(
    '<div id="p" popover="hint" data-part="preview-card" data-side="bottom" style="position-anchor: --p; position-area: bottom; position-try-fallbacks: flip-block, flip-inline"><b>clarusjs</b></div>')
  expect(await render('preview-card-trigger', { target: 'p', href: '/x' }, { default: 'clarusjs' })).toBe(
    '<a href="/x" interestfor="p" data-part="preview-card-trigger" style="anchor-name: --p; interest-delay: 600ms 300ms">clarusjs</a>')
  expect(statefulOf('preview-card')).toBe(false)
  expect(statefulOf('preview-card-trigger')).toBe(true)
})

test('#682 menubar: role menubar, named, around menus whose triggers are menu items; an island', async () => {
  const page = `@import menubar from './menubar.tscl'
@import menu from './menu.tscl'
@import menuTrigger from './menu-trigger.tscl'
@import menuList from './menu-list.tscl'
@import menuItem from './menu-item.tscl'
<menubar label="Editor">
  <menu id="file"><menuTrigger role="menuitem">File</menuTrigger><menuList><menuItem value="new">New</menuItem></menuList></menu>
</menubar>
`
  const html = await renderPage(page, ['menubar', 'menu', 'menu-trigger', 'menu-list', 'menu-item'])
  expect(html).toMatch(/^<div role="menubar" data-part="menubar" aria-label="Editor"><div data-part="menu"><button type="button" id="file-trigger" popovertarget="file-list"[^>]*role="menuitem"/)
  expect(statefulOf('menubar')).toBe(true)
})

test('#683 navigation menu: a nav list of links and triggers; each trigger a popovertarget button for a panel anchored to the bar', async () => {
  const page = `@import navMenu from './nav-menu.tscl'
@import navMenuTrigger from './nav-menu-trigger.tscl'
@import navMenuPanel from './nav-menu-panel.tscl'
<navMenu id="main" label="Main">
  <li><navMenuTrigger target="products">Products</navMenuTrigger><navMenuPanel id="products"><a href="/a">A</a></navMenuPanel></li>
  <li><a href="/pricing">Pricing</a></li>
</navMenu>
`
  const html = await renderPage(page, ['nav-menu', 'nav-menu-trigger', 'nav-menu-panel'])
  expect(html).toMatch(/^<nav data-part="nav-menu" aria-label="Main" style="anchor-name: --main"><ul data-part="nav-list">/)
  expect(html).toContain('<button type="button" popovertarget="products" aria-controls="products" aria-expanded="false" data-part="nav-trigger">Products</button>')
  expect(html).toContain('<div id="products" popover="auto" data-part="nav-panel" style="position-anchor: --main; position-area: bottom span-all; width: anchor-size(width)"><a href="/a">A</a></div>')
  expect(html).toContain('<span data-part="nav-indicator" aria-hidden="true"></span></nav>')
  expect(statefulOf('nav-menu')).toBe(true)
  expect(statefulOf('nav-menu-trigger')).toBe(false)
  expect(statefulOf('nav-menu-panel')).toBe(false)
})

test('#685 sortable list: a named list (one drop zone) of draggable, focusable items in [value]\'s order; an island', async () => {
  const html = await render('sortable-list', { label: 'Priorities', value: ['b', 'a'], labels: { a: 'Alpha', b: 'Beta' } })
  expect(html).toMatch(/^<div data-part="sortable-list"><ul data-drop="list" aria-label="Priorities" data-part="sortable-items">/)
  // One Tab stop (#844): the first item's, until rovingFocus moves it; each item says it's sortable and how
  expect([...html.matchAll(/<li data-part="sortable-item" data-drag="(\w)" tabindex="(-?\d)" aria-roledescription="sortable item" aria-describedby="([\w-]+)">(\w+)</g)].map((m) => `${m[1]}=${m[4]} ${m[2]}`)).toEqual(['b=Beta 0', 'a=Alpha -1'])
  expect(html).toMatch(/<p id="[\w-]+" hidden>Space picks an item up/)
  expect(statefulOf('sortable-list')).toBe(true)
})

test('#691 form errors: hidden without errors; with them a list of each message as a link to its field', async () => {
  // #858 A3: not an alert: one re-reads the whole remaining list each time an error is fixed, and talks over the
  // focus move to the first field (which reads that field's message itself)
  expect(await render('form-errors', { errors: [] })).toBe('<div data-part="form-errors" tabindex="-1" hidden></div>')
  expect(statefulOf('form-errors')).toBe(true) // its links focus their fields
  const html = await render('form-errors', { errors: [{ path: 'email', message: 'Enter an email' }, { path: 'name', message: 'Enter your name' }], ids: { email: 'acct-email' } })
  expect(html).toContain('<p data-part="form-errors-title">There is a problem</p><ul><li><a href="#acct-email">Enter an email</a></li><li><a href="#name">Enter your name</a></li></ul>')
})

test('#1762 form errors: each link goes to the error\'s own id (f.errors gives it), the path when it has none; ids, deprecated, still wins', async () => {
  const errors = [{ path: 'email', message: 'Enter an email', id: 'cl-msg-1' }, { path: 'name', message: 'Enter your name', id: '' }]
  expect(await render('form-errors', { errors })).toContain('<li><a href="#cl-msg-1">Enter an email</a></li><li><a href="#name">Enter your name</a></li>')
  expect(await render('form-errors', { errors, ids: { email: 'acct-email' } })).toContain('<a href="#acct-email">')
})

test('#1244 file drop: a real file input behind its labelled drop zone, so without JavaScript it still picks and sends files', async () => {
  const html = await render('file-drop', { id: 'up', name: 'docs', accept: 'image/*', label: 'Photos', hint: ['Drop images here', 'Up to 5 MB'] }, { icon: '<svg></svg>', prompt: '<b>or paste</b>' })
  expect(html).toBe('<div data-part="file-drop-root"><label for="up" data-part="file-drop"><svg></svg><span data-part="file-label">Photos</span>'
    + '<span data-part="file-hint">Drop images here</span><span data-part="file-hint">Up to 5 MB</span><b>or paste</b></label>'
    + '<template data-slot="remove"></template><template data-slot="file"></template>'
    + '<input type="file" id="up" name="docs" accept="image/*" multiple data-part="file-input"></div>')
  expect(await render('file-drop', { id: 'one', multiple: false, disabled: true })).toContain('<input type="file" id="one" name="files" disabled data-part="file-input">')
})

test('#1243 accordion: an item disabled stays shut, out of the Tab order; the icon slot fills its icon; alone it ships no JavaScript, the root is the opt-in island', async () => {
  expect(await render('accordion-item', { disabled: true, open: true }, { trigger: 'a', icon: '<svg></svg>', default: 'b' }))
    .toBe('<details data-disabled="" data-part="accordion-item"><summary tabindex="-1" aria-disabled="true" data-part="trigger">a<span data-part="accordion-icon" aria-hidden="true"><svg></svg></span></summary><div data-part="panel">b</div></details>')
  expect(statefulOf('accordion-item')).toBe(false)
  expect(statefulOf('accordion')).toBe(true)
  expect(await render('accordion', {}, { default: '<p>x</p>' })).toBe('<div data-part="accordion" data-orientation="vertical"><p>x</p></div>')
})

test('#1241 menu: checkbox and radio items, a group with its label, a separator, a submenu beside its trigger; the menu, checkbox item, radio group and submenu are islands', async () => {
  const page = `@import menu from './menu.tscl'
@import menuList from './menu-list.tscl'
@import menuItem from './menu-item.tscl'
@import menuCheckboxItem from './menu-checkbox-item.tscl'
@import menuRadioGroup from './menu-radio-group.tscl'
@import menuRadioItem from './menu-radio-item.tscl'
@import menuGroup from './menu-group.tscl'
@import menuSeparator from './menu-separator.tscl'
@import menuSub from './menu-sub.tscl'
@import menuSubTrigger from './menu-sub-trigger.tscl'
<menu id="view">
  <menuList>
    <menuCheckboxItem [checked]="true">Sidebar</menuCheckboxItem>
    <menuSeparator />
    <menuGroup id="view-sort" label="Sort by"><menuRadioGroup value="date"><menuRadioItem value="name">Name</menuRadioItem><menuRadioItem value="date" shortcut="⌘D">Date</menuRadioItem></menuRadioGroup></menuGroup>
    <menuSub id="zoom"><menuSubTrigger>Zoom</menuSubTrigger><menuList><menuItem value="in">In</menuItem></menuList></menuSub>
  </menuList>
</menu>
`
  const html = await renderPage(page, ['menu', 'menu-list', 'menu-item', 'menu-checkbox-item', 'menu-radio-group', 'menu-radio-item', 'menu-group', 'menu-separator', 'menu-sub', 'menu-sub-trigger'])
  expect(html).toContain('<button type="button" role="menuitemcheckbox" tabindex="-1" aria-checked="true" data-state="checked" data-part="menu-checkbox-item"><span data-part="menu-item-indicator" aria-hidden="true"></span>Sidebar</button>')
  expect(html).toContain('<div role="separator" data-part="menu-separator"></div>')
  expect(html).toContain('<div role="group" aria-labelledby="view-sort-label" data-part="menu-group"><div id="view-sort-label" data-part="menu-label">Sort by</div><div role="group" data-part="menu-radio-group">')
  expect(html).toContain('<button type="button" role="menuitemradio" tabindex="-1" aria-checked="false" data-state="unchecked" data-value="name" data-part="menu-radio-item">')
  expect(html).toContain('aria-checked="true" data-state="checked" data-value="date" data-part="menu-radio-item"><span data-part="menu-item-indicator" aria-hidden="true"></span>Date<kbd data-part="menu-shortcut">⌘D</kbd></button>')
  expect(html).toContain('<div data-part="menu-sub"><button type="button" role="menuitem" tabindex="-1" id="zoom-trigger" popovertarget="zoom-list" popovertargetaction="show" aria-haspopup="menu" aria-controls="zoom-list" aria-expanded="false" data-state="closed" style="anchor-name: --zoom" data-part="menu-sub-trigger">Zoom<span data-part="menu-sub-icon" aria-hidden="true"></span></button>'
    + '<div id="zoom-list" popover="auto" role="menu" aria-labelledby="zoom-trigger" style="position-anchor: --zoom; position-area: inline-end span-block-end; position-try-fallbacks: flip-inline, flip-block" data-part="menu-list">'
    + '<button type="button" role="menuitem" tabindex="-1" data-value="in" data-menu="zoom" data-part="menu-item">In</button></div></div>')
  for (const p of ['menu-radio-item', 'menu-group', 'menu-label', 'menu-separator', 'menu-sub-trigger']) expect(statefulOf(p), p).toBe(false)
  // menu-sub provides its id to its trigger and list; inside the menu island that takes a script of its own
  for (const p of ['menu-checkbox-item', 'menu-radio-group', 'menu-sub']) expect(statefulOf(p), p).toBe(true)
})

test('#910·7: the combobox and autocomplete roots render data-state="closed" (open in the browser: data-state="open")', async () => {
  expect(await render('combobox', { id: 'c', label: 'Fruit', options: [{ value: 'a', label: 'Apple' }] })).toMatch(/data-part="combobox"[^>]* data-state="closed"/)
  expect(await render('autocomplete', { id: 'a', label: 'Search', options: [] })).toMatch(/data-part="autocomplete"[^>]* data-state="closed"/)
})

test('#1253 field: prefix and suffix slots sit beside the control; with neither, the markup is what it was', async () => {
  const plain = await render('field', { id: 'price', label: 'Price' })
  expect(plain).toMatch(/<label for="price" data-part="label">Price<\/label><input id="price"/) // nothing between
  expect(plain).toMatch(/data-part="control"[^>]*><p id="price-message"/)
  const adorned = await render('field', { id: 'price', label: 'Price' }, { prefix: '<span>$</span>', suffix: '<button type="button">Clear</button>' })
  expect(adorned).toMatch(/<\/label><span>\$<\/span><input id="price"[^>]*data-part="control"[^>]*><button type="button">Clear<\/button><p id="price-message"/)
})

test('#1253 field: control="textarea" is a <textarea> with the same wiring (ids, description, error, rows)', async () => {
  const html = await render('field', { id: 'bio', label: 'Bio', control: 'textarea', rows: 3, description: 'A line or two.', error: 'Too long', show: true, value: 'Hi' })
  expect(html).not.toContain('<input')
  expect(html).toMatch(/<textarea id="bio"[^>]* rows="3"[^>]* aria-invalid="true" aria-describedby="bio-description bio-error"[^>]* data-part="control">Hi<\/textarea>/)
  expect(html).toContain('<p id="bio-description" data-part="description">A line or two.</p>')
})

test('#1779 field: a description slot takes help text with markup, linked as [description] is; unfilled, nothing changes', async () => {
  const html = await render('field', { id: 'pw', label: 'Password', description: 'ignored' }, { description: 'See <a href="/rules">the rules</a>' })
  expect(html).toMatch(/aria-describedby="pw-description"/)
  expect(html.replace(/<!--[^>]*-->/g, '')).toMatch(/<div id="pw-description" data-part="description">\s*See\s*<a href="\/rules">the rules<\/a>\s*<\/div>/)
  expect(html).not.toContain('ignored')
  const plain = await render('field', { id: 'pw', label: 'Password' })
  expect(plain).not.toContain('aria-describedby')
  expect(plain).not.toContain('pw-description')
})

test('#1252: checkbox-item, radio, switch and fieldset take a label (legend) slot inside the same part; the string prop still works', async () => {
  const radios = await renderPage(`@import radioGroup from './radio-group.tscl'
@import radio from './radio.tscl'
<radioGroup name="plan" label="Plan" value="year">
  <radio value="year">@slot('label') { Yearly <span class="chip">Save 20%</span> }</radio><radio value="month" label="Monthly" />
</radioGroup>
`, ['radio-group', 'radio'])
  expect(radios).toContain('<span data-part="label">Yearly<span class="chip">Save 20%</span></span>')
  expect(radios).toContain('<span data-part="label">Monthly</span>')
  const boxes = await renderPage(`@import checkboxGroup from './checkbox-group.tscl'
@import checkboxItem from './checkbox-item.tscl'
<checkboxGroup name="f" label="Filters" [value]="[]">
  <checkboxItem value="new">@slot('label') { New <span class="count">12</span> }</checkboxItem>
</checkboxGroup>
`, ['checkbox-group', 'checkbox-item'])
  expect(boxes).toContain('<span data-part="label">New<span class="count">12</span></span>')
  expect(await render('switch', { name: 'wifi' }, { label: 'Wi-Fi <small>5 GHz</small>' })).toMatch(/<span data-part="label">Wi-Fi<small>5 GHz<\/small><\/span>/)
  expect(await render('switch', { label: 'Wi-Fi' })).toMatch(/<span data-part="label">Wi-Fi<\/span>/)
  expect(await render('fieldset', {}, { legend: 'Single sign-on <span class="chip">Enterprise</span>', default: '<input>' }))
    .toContain('<legend data-part="legend">Single sign-on<span class="chip">Enterprise</span></legend>')
})
