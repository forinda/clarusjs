// <icon name="set:name" />: a built-in tag, rendered as inline SVG at build time from the resolver the caller passes.
import { expect, test } from 'vitest'
import { checkIcons, compile, parse, ClarusError, type CompileOptions } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'
import { isIsland } from '../../src/compiler/ir.ts'

const ICONS: Record<string, { body: string; width: number; height: number; left: number; top: number }> = {
  'test:rocket': { body: '<path d="M1 1"/>', width: 24, height: 24, left: 0, top: 0 },
  'test:wide': { body: '<path/>', width: 48, height: 24, left: 0, top: 0 },
  'test:offset': { body: '<path/>', width: 24, height: 24, left: 2, top: 3 },
  'test:users': { body: '<circle r="1"/>', width: 24, height: 24, left: 0, top: 0 },
}
const icon: CompileOptions['icon'] = (name) => {
  if (ICONS[name]) return { data: ICONS[name]! }
  const [set] = name.split(':')
  if (set !== 'test') return { missing: 'set', set: set! }
  return { missing: 'icon', set: 'test', suggestions: name === 'test:rockt' ? ['rocket'] : [] }
}
const html = async (src: string): Promise<string> => {
  const { code } = compile(src, { file: 'c.tscl', target: 'server', icon, scope: 'x' })
  return ((await importCode(code, 'icon', {}, true)) as { render: (p?: object) => string }).render({})
}
const error = (src: string, options: Partial<CompileOptions> = { icon }): ClarusError => {
  try {
    compile(src, { file: 'c.tscl', target: 'server', ...options })
  } catch (e) {
    if (e instanceof ClarusError) return e
    throw e
  }
  throw new Error('compiled without an error')
}

test('<icon> renders the icon as an inline svg: 1em high, the set\'s viewBox, hidden from screen readers', async () => {
  expect(await html('<p><icon name="test:rocket" /></p>')).toBe(
    '<p class="cl-c-x"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" data-icon="test:rocket" aria-hidden="true"><path d="M1 1"/></svg></p>',
  )
})

// #2137: which icon an svg is, to style or test by (svg[data-icon] for all, [data-icon="lucide:rocket"] for one)
test('the svg says which icon it is: data-icon="set:name"; one the author writes wins', async () => {
  expect(await html('<p><icon name="test:rocket" /></p>')).toContain('viewBox="0 0 24 24" data-icon="test:rocket" aria-hidden="true"')
  const own = await html('<p><icon name="test:rocket" data-icon="launch" /></p>')
  expect(own).toContain('data-icon="launch"')
  expect(own).not.toContain('data-icon="test:rocket"')
})

test('with [map], each branch\'s svg names its own icon', async () => {
  const src = `<script lang="ts">const { tab } = defProps<{ tab: string }>()</script>\n<p><icon [name]="tab" [map]="{ home: 'test:rocket', team: 'test:users' }" /></p>`
  const { code } = compile(src, { file: 'c.tscl', target: 'server', icon, scope: 'x' })
  const mod = (await importCode(code, 'icon-map-name', {}, true)) as { render: (p?: object) => string }
  expect(mod.render({ tab: 'team' })).toContain('data-icon="test:users"')
  expect(mod.render({ tab: 'home' })).toContain('data-icon="test:rocket"')
})

test('a non-square icon keeps its proportions; viewBox carries left and top', async () => {
  expect(await html('<p><icon name="test:wide" /></p>')).toContain('width="2em" height="1em" viewBox="0 0 48 24"')
  expect(await html('<p><icon name="test:offset" /></p>')).toContain('viewBox="2 3 24 24"')
})

test('width and height override; a label makes it an image; other attributes pass through', async () => {
  const out = await html('<p><icon name="test:rocket" width="32" class="big" data-x="1" aria-label="Launch" /></p>')
  expect(out).toContain('<svg xmlns="http://www.w3.org/2000/svg" height="1em" viewBox="0 0 24 24" data-icon="test:rocket" role="img" width="32" class="big" data-x="1" aria-label="Launch">')
  expect(out).not.toContain('aria-hidden')
  expect(out).not.toContain('name=')
})

test("at a component's root, the scope class merges with the icon's own class", async () => {
  const out = await html('<icon name="test:rocket" class="big" />')
  expect(out).toMatch(/^<svg [^>]*class="(big cl-c-x|cl-c-x big)"/)
})

test('a bound attribute on an icon in an island is reactive like on any element', () => {
  const { code } = compile('<script>let on = state(false)</script>\n<icon name="test:rocket" [class]="on ? \'on\' : \'\'" />', { file: 'c.tscl', target: 'server', clientUrl: '/c.js', icon })
  expect(code).toContain('data-cl-a=\\"0\\"><path d=') // the svg's reactive-attribute marker, in a JS string
})

test('in an island, an icon inside @if is part of the client code; outside blocks it is not', () => {
  const inside = compile('<script>let open = state(false)</script>\n<div>@if (open) {<icon name="test:rocket" />}</div>', { file: 'c.tscl', target: 'client', icon })
  expect(inside.code).toContain('<path d=\\"M1 1\\"/>') // in a JS string
  const outside = compile('<script>let n = state(0)</script>\n<div><icon name="test:rocket" /><b>{{ n }}</b></div>', { file: 'c.tscl', target: 'client', icon })
  expect(outside.code).not.toContain('M1 1')
})

test('a component imported as icon wins over the built-in', () => {
  const { code } = compile("@import icon from './icon.tscl'\n<p><icon [name]=\"'x'\" /></p>", { file: 'c.tscl', target: 'server', icon })
  expect(code).toContain('icon.tscl')
  expect(code).not.toContain('<svg')
})

test('errors, each at the <icon>: no name, a bound name, content, a missing set or icon, no resolver', () => {
  const at = (src: string, options?: Partial<CompileOptions>) => {
    const e = error(src, options)
    return `${e.line}:${e.column} ${e.message.replace(/^\S+ /, '')}`
  }
  expect(at('<p>\n  <icon /></p>')).toBe('2:3 <icon> needs a name: <icon name="lucide:rocket" />')
  expect(at('<p><icon [name]="x" /></p>')).toMatch(/^1:4 a bound name needs \[map\]/)
  expect(at('<p><icon name="test:rocket">x</icon></p>')).toBe('1:4 <icon> takes no content')
  expect(at('<p><icon name="lucide:rocket" /></p>')).toBe("1:4 no icon set 'lucide': install it with pnpm add -D @iconify-json/lucide")
  expect(at('<p><icon name="test:rockt" /></p>')).toBe("1:4 no icon 'rockt' in test (did you mean 'rocket'?)")
  expect(at('<p><icon name="test:zzz" /></p>')).toBe("1:4 no icon 'zzz' in test")
  expect(at('<p><icon name="test:rocket" /></p>', {})).toBe('1:4 icons are resolved at build time: <icon> needs clarusjs/vite or clarusjs check (the playground has no icon sets)')
})

test('a resolver that throws (an unsupported icon) is a located error', () => {
  const e = error('<p><icon name="test:rocket" /></p>', { icon: () => { throw new Error('the icon test:rocket uses hFlip, which <icon> doesn\'t support yet') } })
  expect(`${e.line}:${e.column}`).toBe('1:4')
  expect(e.message).toContain('hFlip')
})

test('checkIcons reports every icon error in a file, in @if and @for too', () => {
  const src = '<p><icon name="test:rockt" /></p>\n@if (a) {<icon name="nope:x" />}\n@for (x of xs; track x) {<icon />}\n<icon name="test:rocket" />'
  const errors = checkIcons(parse(src, 'c.tscl'), 'c.tscl', src, icon)
  expect(errors.map((e) => `${e.line}:${e.column}`)).toEqual(['1:4', '2:10', '3:26'])
})

test("the author's own aria-hidden, role, viewBox and xmlns win, each once", async () => {
  const out = await html('<p><icon name="test:rocket" aria-hidden="false" role="presentation" viewBox="0 0 1 1" /></p>')
  const svg = /<svg[^>]*>/.exec(out)![0]
  for (const name of ['aria-hidden', 'role', 'viewBox', 'xmlns', 'width', 'height']) expect(svg.match(new RegExp(` ${name}=`, 'g'))?.length ?? 0, name).toBeLessThanOrEqual(1)
  expect(svg).toContain('aria-hidden="false"')
  expect(svg).toContain('role="presentation"')
  expect(svg).toContain('viewBox="0 0 1 1"')
})

test('a name is set:icon; one without a set says so', () => {
  const e = error('<p><icon name="rocket" /></p>')
  expect(e.message).toMatch(/1:4 <icon> name is set:icon, like lucide:rocket \(got 'rocket'\)$/)
  expect(error('<p><icon name="a/../b:x" /></p>').message).toMatch(/name is set:icon/)
})

test('a component imported as svg leaves the svg an <icon> becomes alone', () => {
  const { code } = compile("@import svg from './svg.tscl'\n<p><icon name=\"test:rocket\" /></p>", { file: 'c.tscl', target: 'server', icon })
  expect(code).toContain('<path d=\\"M1 1\\"/>')
})

test('title is not a label: an svg is named by aria-label or aria-labelledby, so a titled icon stays hidden', async () => {
  const out = await html('<p><icon name="test:rocket" title="Launch" /></p>')
  expect(out).toContain('aria-hidden="true"')
  expect(out).not.toContain('role="img"')
})

// #777: a bound name picks from [map], an object literal or a const of the component's own script; it compiles to the
// @if chain over static icons, one branch per distinct icon.
test('#777: <icon [name] [map]> draws the mapped icon; a key not in the map draws nothing', async () => {
  const src = `<div>\n@for (k of ['home', 'team', 'people', 'nope']; track k) {<i><icon [name]="k" [map]="{ home: 'test:rocket', team: 'test:users', 'people': 'test:users' }" class="nav" /></i>}\n</div>`
  const out = await html(src)
  const items = out.match(/<i[^>]*>.*?<\/i>/g)!
  expect(items).toHaveLength(4)
  expect(items[0]).toContain('<path d="M1 1"/>')
  expect(items[1]).toContain('<circle r="1"/>')
  expect(items[2]).toContain('<circle r="1"/>')
  expect(items[3]).not.toContain('<svg')
  expect(items[0]).toMatch(/<svg [^>]*class="nav"/)
  expect(out).not.toContain('map=')
})

test("#777: [map] names a top-level const of the component's script, as const allowed", async () => {
  const src = `<script lang="ts">\n  const ICONS = { home: 'test:rocket', team: 'test:users' } as const\n</script>\n<div>\n@for (k of ['team']; track k) {<i><icon [name]="k" [map]="ICONS" /></i>}\n</div>`
  // A script statement makes an island (an inline map keeps a component without state shipping nothing)
  const { code } = compile(src, { file: 'c.tscl', target: 'server', icon, scope: 'x', clientUrl: '/c.js' })
  const out = ((await importCode(code, 'icon-const', {}, true)) as { render: (p?: object) => string }).render({})
  expect(out).toContain('<circle r="1"/>')
  expect(out).not.toContain('M1 1')
})

test('#777: in an island the listed icons ride in its code, and the name is reactive', () => {
  const { code } = compile(`<script>let tab = state('home')</script>\n<div><icon [name]="tab" [map]="{ home: 'test:rocket', team: 'test:users' }" /><button (click)="tab = 'team'">x</button></div>`, { file: 'c.tscl', target: 'client', icon })
  expect(code).toContain('M1 1')
  expect(code).toContain('circle r=')
})

test('#777: errors at the tag: [map] without [name], a value not a literal set:name, a map not readable, a bad icon', () => {
  const at = (src: string) => {
    const e = error(src)
    return `${e.line}:${e.column} ${e.message.replace(/^\S+ /, '')}`
  }
  expect(at(`<p><icon name="test:rocket" [map]="{ a: 'test:rocket' }" /></p>`)).toMatch(/^1:4 \[map\] needs a bound \[name\]/)
  expect(at(`<p><icon [name]="k" [map]="{ a: other }" /></p>`)).toMatch(/^1:4 \[map\] values are 'set:name' strings/)
  expect(at(`@import { ICONS } from './icons.ts'\n<p><icon [name]="k" [map]="ICONS" /></p>`)).toMatch(/^2:4 \[map\] ICONS is imported, and an imported map is read at build time: it needs clarusjs\/vite or clarusjs check/)
  expect(at(`<p><icon [name]="k" [map]="{ a: 'test:rockt' }" /></p>`)).toBe("1:4 no icon 'rockt' in test (did you mean 'rocket'?)")
})

test('#777: checkIcons reports a mapped icon that does not exist', () => {
  const src = `<p><icon [name]="k" [map]="{ a: 'test:rocket', b: 'nope:x' }" /></p>`
  expect(checkIcons(parse(src, 'c.tscl'), 'c.tscl', src, icon).map((e) => e.message)).toEqual([expect.stringContaining("no icon set 'nope'")])
})

test('#1669 review: an empty [map] and a [map] name hidden by a template binding are errors at the tag', () => {
  const at = (src: string) => {
    const e = error(src)
    return `${e.line}:${e.column} ${e.message.replace(/^\S+ /, '')}`
  }
  expect(at(`<p><icon [name]="'home'" [map]="{}" /></p>`)).toMatch(/^1:4 \[map\] is empty/)
  const script = `<script>\n  const ICONS = { home: 'test:rocket' }\n</script>\n`
  expect(at(`${script}<div>@for (ICONS of [{ team: 'test:users' }]; track ICONS.team) {<p><icon [name]="'team'" [map]="ICONS" /></p>}</div>`)).toMatch(/^4:\d+ \[map\] "ICONS" is also a name in this template/)
  expect(at(`${script}<div>@await (p) {} @then (ICONS) {<p><icon [name]="'home'" [map]="ICONS" /></p>}</div>`)).toMatch(/\[map\] "ICONS" is also a name in this template/)
  // a different loop name leaves the script const usable
  expect(() => compile(`${script}<div>@for (k of ['home']; track k) {<p><icon [name]="k" [map]="ICONS" /></p>}</div>`, { file: 'c.tscl', target: 'server', icon, scope: 'x', clientUrl: '/c.js' })).not.toThrow()
})

test('#1669 review: only the names a pattern binds hide a [map] name, not its property keys', () => {
  const script = `@import list from './list.tscl'\n<script>\n  const ICONS = { home: 'test:rocket' }\n</script>\n`
  const run = (body: string) => () => compile(`${script}${body}`, { file: 'c.tscl', target: 'server', icon, scope: 'x', clientUrl: '/c.js' })
  expect(run(`<list>@slot('row', { ICONS: row }) {<p><icon [name]="row" [map]="ICONS" /></p>}</list>`)).not.toThrow()
  expect(run(`<list>@slot('row', { ICONS }) {<p><icon [name]="'home'" [map]="ICONS" /></p>}</list>`)).toThrow(/\[map\] "ICONS" is also a name/)
})

test('#2134: a const only an <icon [map]> reads keeps a component stateless; other code, or a map that is not only literals, still makes an island', () => {
  const island = (script: string, template = '<icon [name]="kind" [map]="ICONS" />') => {
    const src = `<script lang="ts">\n  const { kind } = defProps<{ kind: 'a' | 'b' }>()\n${script}\n</script>\n${template}\n`
    return isIsland(parse(src, 'x.tscl'), 'x.tscl', src)
  }
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' }")).toBe(false)
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' } as const")).toBe(false)
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' } satisfies Record<string, string>")).toBe(false)
  // a type naming it is no read (#2138 review)
  expect(island("  type K = keyof typeof ICONS\n  const ICONS = { a: 'test:rocket', b: 'test:star' }")).toBe(false)
  // another binding in the template reads it: that one still runs in the browser (#2138 review)
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' }", '<icon [name]="kind" [map]="ICONS" /><input type="checkbox" [indeterminate]="!!ICONS.a" />')).toBe(true)
  // the const is code when the template doesn't use it as a map, or shares its statement with another name
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' }", '<p>{{ kind }}</p>')).toBe(true)
  expect(island("  const ICONS = { a: 'test:rocket' }, n = Date.now()")).toBe(true)
  expect(island("  const ICONS = { a: 'test:rocket', b: 'test:star' }\n  console.log(ICONS)")).toBe(true)
  // a let, or a value worked out, is code
  expect(island("  let ICONS = { a: 'test:rocket', b: 'test:star' }")).toBe(true)
  expect(island("  const ICONS = pick()")).toBe(true)
  // a component of the project's own named icon takes the tag: its [map] is a prop like any other
  expect(isIsland(parse("@import icon from './my-icon.tscl'\n<script lang=\"ts\">\n  const ICONS = { a: 'x' }\n</script>\n<icon [map]=\"ICONS\" />\n", 'x.tscl'), 'x.tscl', '')).toBe(true)
})

test('#2135: [map] may be an export const imported from a module, read from its text at build time', async () => {
  const modules: Record<string, string> = {
    './icons.ts': "export const NAV = { home: 'test:rocket', team: 'test:users' } as const\nexport const OTHER = { a: 'test:wide' }\n",
    '~/lib/icons': "import type { X } from './x'\nconst inner = 1\nexport const NAV = { home: 'test:offset' } satisfies Record<string, string>\n",
  }
  const iconModule = (spec: string) => modules[spec]
  const render = async (src: string, props: object) => {
    const { code } = compile(src, { file: 'imp.tscl', target: 'server', icon, iconModule, scope: 'x' })
    // the module the import names, as it'd be built (the server module keeps the import)
    const deps = { './icons.ts': 'export const NAV = {}', '~/lib/icons': 'export const NAV = {}', './ts.ts': 'export const NAV = {}' }
    return ((await importCode(code, 'icon', deps, true)) as { render: (p?: object) => string }).render(props)
  }
  // a script import, renamed, and a template @import; the module is never run (it imports a type, which can't)
  const script = `<script lang="ts">\n  import { NAV as ICONS } from './icons.ts'\n  const { k } = defProps<{ k: 'home' | 'team' }>()\n</script>\n<p><icon [name]="k" [map]="ICONS" /></p>`
  expect(await render(script, { k: 'team' })).toContain('<circle r="1"/>')
  expect(await render(script, { k: 'home' })).toContain('<path d="M1 1"/>')
  expect(await render(`@import { NAV } from '~/lib/icons'\n@input k: string\n<p><icon [name]="k" [map]="NAV" /></p>`, { k: 'home' })).toContain('viewBox="2 3 24 24"')
  // it doesn't make a component an island: an import is a declaration
  expect(isIsland(parse(script, 'imp.tscl'), 'imp.tscl', script)).toBe(false)
  // errors at the tag: no such module, no such export, an export that isn't an object literal
  const fails = (src: string) => error(src, { icon, iconModule }).message.replace(/^\S+ /, '')
  expect(fails(`@import { NAV } from './nowhere.ts'\n@input k: string\n<p><icon [name]="k" [map]="NAV" /></p>`)).toBe("[map] NAV: no module './nowhere.ts'")
  expect(fails(`@import { MISSING } from './icons.ts'\n@input k: string\n<p><icon [name]="k" [map]="MISSING" /></p>`)).toBe("[map] MISSING: './icons.ts' has no export const MISSING = { … } (an object literal of 'set:name' strings)")
  // a type-only specifier beside it (#2138 review), and a module with TypeScript a <script> can't hold (an enum, a class's
  // private member): only the export is read
  modules['./ts.ts'] = "export enum Status { Active }\nclass A { private x = 1 }\nexport const NAV = { home: 'test:rocket' }\n"
  expect(await render(`@import { type Status, NAV } from './ts.ts'\n@input k: string\n<p><icon [name]="k" [map]="NAV" /></p>`, { k: 'home' })).toContain('<path d="M1 1"/>')
  modules['./bad.ts'] = "export const NAV = make()\n"
  expect(fails(`@import { NAV } from './bad.ts'\n@input k: string\n<p><icon [name]="k" [map]="NAV" /></p>`)).toContain("'./bad.ts' has no export const NAV")
})

test('#2135: an edited map module compiles the component again (the front cache follows the module)', () => {
  let text = "export const NAV = { home: 'test:rocket' }\n"
  const src = `@import { NAV } from './icons.ts'\n@input k: string\n<p><icon [name]="k" [map]="NAV" /></p>`
  const out = () => compile(src, { file: 'cache-2135.tscl', target: 'server', icon, iconModule: () => text, scope: 'x' }).code
  expect(out()).toContain('M1 1')
  text = "export const NAV = { home: 'test:users' }\n"
  expect(out()).toContain('<circle r=')
})
