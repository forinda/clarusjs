// #368: the theme's stylesheet is written with Tailwind (src/styles/theme.css) and built to the plain src/theme.css the
// package ships. Sites need no Tailwind; the tokens still restyle everything.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { classes } from '../scripts/classes.js'

const root = resolve(import.meta.dirname, '..')
const cli = resolve(dirname(createRequire(import.meta.url).resolve('@tailwindcss/cli/package.json')), 'dist/index.mjs')
/** The built stylesheet, written to a file as `pnpm css` writes it (stdout ends with one more newline). */
const build = (input: string) => {
  execFileSync(process.execPath, [resolve(root, 'scripts/classes.js')], { cwd: root })
  const out = resolve(mkdtempSync(resolve(tmpdir(), 'theme-css-')), 'theme.css')
  execFileSync(process.execPath, [cli, '-i', input, '-o', out], { cwd: root, stdio: 'ignore' })
  return readFileSync(out, 'utf8')
}

test('src/theme.css is the build of src/styles/theme.css (run pnpm css after editing the source)', () => {
  expect(readFileSync(resolve(root, 'src/theme.css'), 'utf8')).toBe(build('src/styles/theme.css'))
})

test("only class attributes are read: a class in a component is built on the theme's tokens, other words aren't", () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'theme-classes-'))
  writeFileSync(resolve(dir, 'part.tscl'), '{{-- hidden block --}}\n<nav class="bg-accent-soft text-muted {{ x }}" hidden>visible contents</nav>\n')
  expect(classes(dir)).toEqual(['bg-accent-soft', 'text-muted'])
  const css = readFileSync(resolve(root, 'src/theme.css'), 'utf8')
  expect(css).toMatch(/\.bg-accent-soft \{\s*background-color: var\(--td-accent-soft\);/)
  expect(css).toMatch(/\.text-accent \{\s*color: var\(--td-accent\);/) // the version menu's current version
  expect(css).not.toContain('tw\\:')
})

test("no class the theme styles itself is also a Tailwind utility (a part's .contents would get display: contents)", () => {
  const own = new Set<string>()
  for (const file of ['src/styles/theme.css', 'src/lesson.css']) {
    const text = readFileSync(resolve(root, file), 'utf8').replace(/^@import[^\n]*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of text.matchAll(/\.([a-z][\w-]*)/g)) own.add(m[1]!)
  }
  const dir = mkdtempSync(resolve(tmpdir(), 'theme-own-'))
  writeFileSync(resolve(dir, 'in.css'), `@import 'tailwindcss/theme.css' source(none);\n@import 'tailwindcss/utilities.css' source(none);\n@source inline("${[...own].join(' ')}");\n`)
  const css = execFileSync(process.execPath, [cli, '-i', resolve(dir, 'in.css')], { encoding: 'utf8', cwd: root })
  expect([...own].filter((name) => new RegExp(`^\\s*\\.${name} \\{`, 'm').test(css))).toEqual([])
})

test('no Tailwind reset: the theme keeps its own base styles, and a site its own', () => {
  const css = readFileSync(resolve(root, 'src/theme.css'), 'utf8')
  expect(css).not.toContain('preflight')
  expect(css).not.toMatch(/@layer base\s*\{[^}]*\*,\s*::after,\s*::before/)
  expect(css).toContain('--accent: var(--ui-accent, #0b6e70)') // the tokens: the --ui- one, or the theme's own
})

// #1352: a look is a stylesheet in the layer after the theme's. It wins over the theme's rules and utilities whatever
// their specificity, so it restyles the theme without fighting it, and a site's own CSS still wins over the look.
const ORDER = '@layer components.theme-docs, components.theme-docs-look;'
const bare = (file: string) => readFileSync(resolve(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

test("the look layer comes after the theme's, whichever stylesheet loads first", () => {
  for (const file of ['src/theme.css', 'src/lesson.css', ...looks().map((l) => `src/looks/${l}`)]) {
    const css = bare(file)
    expect(css, file).toContain(ORDER)
    expect(css.indexOf(ORDER), file).toBeLessThan(css.search(/@layer components\.theme-docs(-look)? \{/))
  }
})

// The theme's own token, unset by default: @clarusjs/ui always sets --ui-font-heading (to --ui-font), so reading that
// would give a site that sets only --sans system-ui headings under its own body font.
test('headings take --heading-font, and inherit the page font without it', () => {
  expect(bare('src/theme.css')).toMatch(/h1,\s*h2,\s*h3,\s*h4 \{\s*font-family: var\(--heading-font, inherit\);/)
  expect(bare('src/theme.css')).not.toContain('--ui-font-heading')
})

const looks = () => readdirSync(resolve(root, 'src/looks')).filter((f) => f.endsWith('.css'))

// Its tokens are the exception: @clarusjs/ui sets the same --ui-* tokens outside layers, which would beat a layered
// value, so a look's :root block of tokens sits outside the layer too (import the look after ui.css).
test('a built-in look: its rules all in the look layer, outside it only a :root block of tokens', () => {
  expect(looks()).toContain('bridge.css')
  for (const look of looks()) {
    let css = bare(`src/looks/${look}`).replace(/^@layer [^{;]+;\s*$/gm, '').trim()
    const tokens = css.match(/^:root \{([^}]*)\}\s*/)
    if (tokens) {
      for (const decl of tokens[1]!.split(';').map((d) => d.trim()).filter(Boolean)) expect(decl, look).toMatch(/^--[\w-]+:/)
      css = css.slice(tokens[0].length)
    }
    expect(css, look).toMatch(/^@layer components\.theme-docs-look \{[\s\S]*\}$/)
    // one block: the only top-level closing brace is the last character
    let depth = 0
    for (let i = 0; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}' && --depth === 0) expect(i, look).toBe(css.length - 1)
    }
  }
})

// #1208: corners and chrome heights from @clarusjs/ui's tokens, so one page has one set (and a look can change them).
test('parts round with --ui-radius-*, not Tailwind radius utilities; chrome controls take --ui-control-* heights', () => {
  const parts = readdirSync(resolve(import.meta.dirname, '../src'), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.tscl'))
  for (const f of parts) expect(readFileSync(resolve(import.meta.dirname, '../src', f), 'utf8'), f).not.toMatch(/\brounded(-(t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee|x|y))?(-(none|sm|md|lg|xl|2xl|3xl|full))?(?=[\s"'])/) // one corner or side too
  expect(bare('src/styles/theme.css')).not.toMatch(/@apply[^;]*\brounded(-(t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee|x|y))?(-(none|sm|md|lg|xl|2xl|3xl|full))?\b/)
  const css = bare('src/styles/theme.css')
  for (const sel of ['.td-social a, .td-more-button, .td-menu-button {', '.td-theme-toggle {']) {
    const rule = css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)))
    expect(rule, sel).toMatch(/height: var\(--ui-control-(sm|md)/)
  }
})

// #1205: one type scale with @clarusjs/ui. Sizes read the theme's --text-* steps (from --ui-text-*); a literal px size
// only as a var() fallback. Prose keeps 1rem (--text-body), the docs' reading size.
test('text sizes come from the --text-* steps: no literal px size, no Tailwind text size, nothing under 12px', () => {
  const src = (f: string) => bare(f).replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, 'var()') // fallbacks aside
  for (const f of ['src/styles/theme.css', 'src/lesson.css', ...looks().map((l) => `src/looks/${l}`)]) {
    expect(src(f), f).not.toMatch(/font-size:\s*[\d.]+px/)
    expect(src(f), f).not.toMatch(/font:[^;]*\b[\d.]+px/)
  }
  const parts = readdirSync(resolve(root, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tscl'))
  for (const f of parts) expect(readFileSync(resolve(root, 'src', f), 'utf8'), f).not.toMatch(/\btext-(\[[\d.]+px\]|xs|sm|base|lg|xl)(?=[\s"'])/)
  expect(bare('src/styles/theme.css')).toMatch(/--text-xs: var\(--ui-text-xs, [^)]+\)/)
})

// The Bridge ground (the mockup's hairline grid): two textures a site paints as patches, none without the look.
test('Bridge defines --ui-mesh (a hairline grid) and --ui-web (spokes and rings) in its tokens', () => {
  const bridge = bare('src/looks/bridge.css')
  const root = bridge.slice(bridge.indexOf(':root {'), bridge.indexOf('}', bridge.indexOf(':root {')))
  expect(root).toMatch(/--ui-mesh:[^;]*linear-gradient[^;]*linear-gradient/)
  expect(root).toMatch(/--ui-web:[^;]*repeating-conic-gradient[^;]*repeating-radial-gradient/)
  expect(bare('src/styles/theme.css')).not.toMatch(/--ui-(mesh|web):/) // the theme itself has no ground
})

// #1707: the theme reads its own --td-* tokens; the old names (--bg, --accent…) are what they default to, so a site
// setting either keeps working. Each part has its own background and text tokens, defaulting to the page's.
test('#1707: every colour the theme reads is a --td-* token; each defaults to its old name; parts have their own', () => {
  const built = readFileSync(resolve(import.meta.dirname, '../src/theme.css'), 'utf8')
  const old = ['bg', 'fg', 'muted', 'rule', 'accent', 'surface', 'accent-soft', 'code-bg']
  for (const name of old) expect(built, `--td-${name}`).toContain(`--td-${name}: var(--${name})`)
  // read only where an old token is defined (the derived ones, in light and dark) or aliased
  const reads = [...built.matchAll(/^.*var\(--(?:accent-soft|code-bg|bg|fg|muted|rule|accent|surface)[,)].*$/gm)].map((m) => m[0].trim())
  expect(reads.filter((line) => !/^--(?:td-)?(?:accent-soft|code-bg|bg|fg|muted|rule|accent|surface|line-highlight)\s*:/.test(line))).toEqual([])
  // each defaulting to what the part shows today: the page's background, its text (the footer's muted)
  for (const part of ['header', 'sidebar', 'toc', 'footer']) {
    expect(built).toContain(`--td-${part}-bg: var(--td-bg)`)
    expect(built).toContain(`--td-${part}-fg: var(--td-${part === 'footer' ? 'muted' : 'fg'})`)
    expect(built, part).toMatch(new RegExp(`background: var\\(--td-${part}-bg\\)`))
  }
})

// #1711 review: the rules that win over .td-sidebar and the TOC's inline form (below 1280px) read the part tokens too
test('#1711 review: the popover sidebar, its drawer head and links, and the inline TOC read their part\'s tokens', () => {
  const src = readFileSync(resolve(import.meta.dirname, '../src/styles/theme.css'), 'utf8')
  const rule = (selector: string) => src.split('\n').filter((l) => l.trim().startsWith(selector + ' {')).join('\n')
  expect(rule('.td-sidebar[popover]')).toMatch(/background: var\(--td-sidebar-bg\); color: var\(--td-sidebar-fg\)/)
  for (const s of ['.td-sidebar-head', '.td-sidebar-links']) expect(rule(s), s).toContain('background: var(--td-sidebar-bg)')
  expect(rule('.td-toc-inline')).toMatch(/background: var\(--td-toc-bg\); color: var\(--td-toc-fg\)/)
})

test('#916·9: the prose measure is a token, --content-measure, as in lessons: 70ch on docs pages unless a site sets it', () => {
  // The source (the first test keeps the built src/theme.css equal to its build).
  const css = readFileSync(resolve(root, 'src/styles/theme.css'), 'utf8')
  expect(css).toContain('.td-docs .td-content :is(p, ul, ol, blockquote) { max-width: var(--content-measure, 70ch); }')
  expect(css).not.toMatch(/max-width:\s*70ch/)
})

test('#1987 review: the layout breakpoints (the drawer at 1024px, the contents column at 1280px) are ranges (width < 1024px), never max-width: 1023px, so no fractional width falls between two', () => {
  const css = readFileSync(resolve(root, 'src/styles/theme.css'), 'utf8')
  expect(css.match(/max-width:\s*(1023|1279)(\.\d+)?px\)/g) ?? []).toEqual([])
})
