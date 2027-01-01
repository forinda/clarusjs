// Attribute values, shared by server rendering and browser updates so both apply the same rules.

// Attributes whose value is a URL.
const URL_ATTRS = new Set([
  'href', 'src', 'action', 'formaction', 'poster', 'cite', 'background', 'xlink:href',
  'data', 'codebase', 'ping', 'manifest', 'longdesc',
])
// SVG animation values can set an href, but only on animation elements; elsewhere these are ordinary data.
const ANIMATION_ATTRS = new Set(['to', 'from', 'values', 'by'])
const ANIMATION_ELEMENTS = new Set(['animate', 'set', 'animatemotion', 'animatetransform'])
// Attributes that load an image, where a raster data: URL or an object URL (blob:, a preview of a picked file) is fine:
// an image can't run script. Attributes that load a page or a script (iframe, embed, object, script) are static only,
// so a bound value never reaches them; href keeps refusing blob: (a blob of HTML would open as this site's page).
const IMAGE_ATTRS = new Set(['src', 'srcset', 'poster'])
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel'])
const RASTER_DATA = /^data:image\/(png|gif|jpe?g|webp|avif|bmp);/i
/**
 * What `attrValue()` puts in place of a URL it refuses (a `javascript:` link, say): an address that goes nowhere.
 * @example
 * ```ts run
 * attrValue('href', 'javascript:alert(1)') === UNSAFE_URL // => true
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#attrvalue
 */
export const UNSAFE_URL = 'about:invalid#unsafe'

/**
 * Allowlist: a relative URL, a safe scheme, or (for image attributes) a raster data: image or an object URL.
 * Browsers ignore control characters and whitespace around and inside the scheme, so the check does too.
 */
function safeUrl(url: string, image: boolean): boolean {
  const compact = url.replace(/[\u0000- ]/g, '')
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact)?.[1]?.toLowerCase()
  if (!scheme) return true // relative: /x, ../x, #x, ?x
  if (SAFE_SCHEMES.has(scheme)) return true
  return image && (scheme === 'blob' || RASTER_DATA.test(compact))
}

// false is a value here, not a missing attribute: enumerated attributes (removing one means its default), and the
// ARIA states whose absence means "doesn't apply" (no aria-expanded: nothing expands). Other aria-* (aria-current:
// `active ? 'page' : false`) keep false = removed.
/** @internal */
export const ENUMERATED = new Set(['contenteditable', 'draggable', 'spellcheck', 'translate', 'aria-expanded', 'aria-pressed', 'aria-checked', 'aria-selected'])

/**
 * A class from a string (as written), an object (its truthy keys) or an array (flattened, falsy entries dropped), like
 * clsx. Templates use it for `[class]` values and `[class.name]` toggles.
 * @example
 * ```ts run
 * const active = true
 * classValue(['a', active && 'b', { c: true, d: false }]) // => 'a b c'
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/attributes
 */
export function classValue(value: unknown): string {
  // Each class once, single spaces: a written class="star" and a bound 'star on' make "star on". #2150: into one list,
  // with no array made per level (a server render calls this for every element with a class).
  const out: string[] = []
  const add = (n: string) => { if (n && !out.includes(n)) out.push(n) }
  const names = (v: unknown): void => {
    if (!v) return
    if (typeof v === 'string') v.split(/[ \t\n\f\r]+/).forEach(add)
    else if (Array.isArray(v)) v.forEach(names)
    else if (typeof v === 'object') for (const k in v) { if (Object.hasOwn(v, k) && (v as Record<string, unknown>)[k]) add(k) }
    else add(String(v))
  }
  names(value)
  return out.join(' ')
}

/**
 * Whether bound data stays in its place in a style attribute: no braces, comments or escapes, quotes and parens in
 * pairs, every url() a URL the URL check allows (as an image's), and for one property's value (`one`) no ';', so it
 * can't add declarations. A whole declaration list keeps its ';' (and so a url(data:…;base64,…)).
 */
function cssOk(s: string, one?: boolean): boolean {
  const n = (c: string) => s.split(c).length
  return !(one ? /[;{}\\]|\/\*/ : /[{}\\]|\/\*/).test(s) && n('"') % 2 > 0 && n("'") % 2 > 0 && n('(') == n(')') && s.split(/url\(\s*['"]?/i).slice(1).every((u) => safeUrl(u, true))
}

/**
 * A style from a string (as written), an object (camelCase keys to kebab-case, custom properties as they are; null,
 * undefined, false and '' left out; no units added) or an array of those. A value that could reach
 * past its place is left out too: an object's value with a ';' (it could add declarations), and a string or value with
 * braces, a comment, an escape, an unpaired quote or paren, or a url() the URL check refuses. Templates use it for `[style]` values and
 * `[style.prop]` bindings.
 * @example
 * ```ts run
 * const accent = 'tomato'
 * styleValue({ fontSize: '2em', '--accent': accent, color: null }) // => 'font-size: 2em; --accent: tomato;'
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/attributes
 */
export function styleValue(value: unknown): string {
  // A string stays whole (a url(data:…;base64,…) holds a ';'); only a trailing ';' is dropped before joining.
  const decls = (v: unknown): string[] =>
    !v ? [] : typeof v === 'string' ? [v.trim().replace(/;\s*$/, '')].filter(Boolean) : Array.isArray(v) ? v.flatMap(decls) : typeof v === 'object'
      ? Object.entries(v).filter(([, x]) => x != null && x !== false && x !== '').map(([k, x]) => `${k.startsWith('--') ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}: ${x}`)
      : []
  return decls(checked(value)).map((d) => d + ';').join(' ') // in the browser too: branches and rows it renders (#1889)
}

/**
 * styleValue(value) without the properties in `names` (#825): the style a parent passes to a root that binds those
 * with [style.x], which are the root's even when null (an island removes them then). Server only.
 * @internal Compiled components call this; apps don't.
 */
export function styleWithout(value: unknown, names: string[]): string {
  // Split at each ';' outside quotes and parentheses (a url(data:…;base64,…) holds one), however it is spaced
  const decls: string[] = []
  let quote = '', depth = 0, from = 0
  const css = styleValue(value)
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!
    if (quote) { if (c === quote) quote = '' }
    else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ';' && !depth) { decls.push(css.slice(from, i)); from = i + 1 }
  }
  decls.push(css.slice(from))
  return decls.map((d) => d.trim()).filter((d) => d && !names.includes(d.slice(0, d.indexOf(':')).trim().toLowerCase())).map((d) => d + ';').join(' ')
}

// What styleValue() takes on the server: strings and objects' values that cssOk() refuses left out, and keys that
// aren't a property's name (a custom property's, a vendor-prefixed one's): one holding a ; would add declarations (#1994)
const checked = (v: unknown): unknown =>
  typeof v === 'string' ? cssOk(v) && v : Array.isArray(v) ? v.map(checked) : v && typeof v === 'object'
    ? Object.fromEntries(Object.entries(v).filter(([k, x]) => /^(--[^\s:;{}()"'\\<>!,/]+|-?[a-z][\w-]*)$/i.test(k) && (x == null || cssOk(String(x), true)))) : v

// HTML's boolean attributes (Vue's list, plus playsinline), for attrValue() (#831).
/** @internal */
export const BOOLEAN_ATTRS = new Set('allowfullscreen async autofocus autoplay checked controls default defer disabled disablepictureinpicture disableremoteplayback formnovalidate hidden inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(' '))

/**
 * What an attribute should become: `null` removes it, `true` makes it a bare boolean attribute (`"true"` on `aria-*`), a string is its value.
 * URL attributes (`href`, `src`…) are checked: a relative URL or a safe scheme passes, anything else becomes
 * `UNSAFE_URL`. The same check templates use, for packages that write attributes themselves (`@clarusjs/editor`).
 * @example
 * ```ts run
 * attrValue('href', '/docs') // => '/docs'
 * attrValue('href', 'javascript:alert(1)') // => UNSAFE_URL
 * attrValue('disabled', true) // => true
 * attrValue('disabled', 0) // => null
 * ```
 * (A falsy value turns a boolean attribute off.)
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#attrvalue
 */
export function attrValue(name: string, value: unknown, tag?: string): string | true | null {
  if (value == null) return null
  const n = name.toLowerCase()
  // A class from an object or an array (a spread's class, or one bound directly): its classes, never [object Object].
  // An empty class or style adds nothing (a spread without one, a class whose toggles are all off). A class as text is
  // joined the same way (#825): each class once, no stray spaces (a root's class with one its parent passes again).
  if (n === 'class' && typeof value != 'boolean' || n === 'style' && (typeof value === 'object' || value === '')) return (n === 'class' ? classValue : styleValue)(value) || null
  // translate: yes/no. Otherwise false removes it, and true makes it bare, except on aria-*: ARIA reads an empty value
  // as its default ("not set"), so aria-hidden="" doesn't hide (#831).
  if (typeof value === 'boolean') return ENUMERATED.has(n) ? (n === 'translate' ? (value ? 'yes' : 'no') : String(value)) : value && (n.startsWith('aria-') ? 'true' : value) || null
  // HTML's boolean attributes (Vue's list, plus playsinline): any value turns one on, so a falsy one (0, NaN) removes
  // it, as in Vue, whether bound, spread or passed; '' keeps it on (disabled=""), a string stays ('until-found') (#831).
  if (!value && value !== '' && BOOLEAN_ATTRS.has(n)) return null
  const s = String(value)
  if (n === 'style' && !cssOk(s)) return null
  // List-valued URL attributes: every entry must be safe, not just the first.
  if (n === 'srcset') {
    // "url 1x, url 2x"
    const ok = s.split(',').every((candidate) => safeUrl(candidate.trim().split(/\s+/)[0] ?? '', true))
    return ok ? s : UNSAFE_URL
  }
  if (ANIMATION_ATTRS.has(n)) {
    // The compiler passes the tag for these; without one, check them to stay on the safe side.
    if (tag !== undefined && !ANIMATION_ELEMENTS.has(tag.toLowerCase())) return s
    const entries = n === 'values' ? s.split(';') : [s]
    return entries.every((entry) => safeUrl(entry.trim(), false)) ? s : UNSAFE_URL
  }
  if (n === 'ping') return s.split(/\s+/).filter(Boolean).every((url) => safeUrl(url, false)) ? s : UNSAFE_URL
  if (URL_ATTRS.has(n) && !safeUrl(s, IMAGE_ATTRS.has(n))) return UNSAFE_URL
  return s
}

/** Is `name` an attribute whose value is a URL (checked by attrValue())? For the compiler. @internal */
export const isUrlAttr = (name: string): boolean => URL_ATTRS.has(name.toLowerCase()) || name.toLowerCase() === 'srcset'

// Attributes whose URL a site's base applies to (Vite's base: a site at /docs/), for the compiler and h().
const BASE_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'cite', 'data', 'xlink:href'])
const rooted = (u: string) => u.startsWith('/') && !u.startsWith('//')
/** Whether a site's base applies to this attribute's URL (srcset included). @internal The compiler asks. */
export const isBaseAttr = (name: string): boolean => BASE_ATTRS.has(name.toLowerCase()) || name.toLowerCase() === 'srcset'

/**
 * A URL attribute's value with the site's base: a root-relative URL (one `/`) gets it, unless it's already under it
 * (`href()` and `withBase()` give such URLs), so the base never doubles; `srcset` gets it on each candidate. Anything else (another attribute, a full or `//` URL, `#`, `?`, a
 * relative path, a value that isn't a string) is returned as it is, and base `/` changes nothing.
 * @internal The compiler and h() call this; apps use `withBase()` from clarusjs/navigation.
 */
export function baseUrl(base: string, name: string, value: unknown): unknown {
  if (base === '/' || typeof value !== 'string') return value
  const n = name.toLowerCase()
  const prefix = base.replace(/\/$/, '')
  const add = (u: string) => (rooted(u) && !underBase(prefix, u) ? prefix + u : u)
  if (BASE_ATTRS.has(n)) return add(value)
  if (n !== 'srcset') return value
  // As HTML reads a srcset: a URL runs to the next whitespace (commas inside it stay), commas at its end part two
  // candidates, and its descriptors (1x, 640w) run to the next comma.
  let out = ''
  for (let i = 0; i < value.length;) {
    let j = i
    while (j < value.length && /[\s,]/.test(value[j]!)) j++
    out += value.slice(i, j)
    if ((i = j) >= value.length) break
    while (j < value.length && !/\s/.test(value[j]!)) j++
    let url = value.slice(i, j)
    const commas = /,+$/.exec(url)?.[0] ?? ''
    url = url.slice(0, url.length - commas.length)
    out += add(url) + commas
    i = j
    if (commas) continue
    while (j < value.length && value[j] !== ',') j++
    out += value.slice(i, j)
    i = j
  }
  return out
}

/**
 * `url` is already under the base path `prefix` (`/docs`): it is the prefix, or the prefix then `/`, `?` or `#`
 * (`/docs/guide`, `/docs?q=1`, `/docs#top`; not `/documents`). '' (base /): every root-relative URL. @internal
 */
export const underBase = (prefix: string, url: string): boolean => url.startsWith(prefix) && (url.length === prefix.length || '/?#'.includes(url[prefix.length]!))

/**
 * An attributes object (a spread, or what a component passes on to its root) with the site's base on its URL
 * attributes, as baseUrl() gives each one. The same object when there's nothing to do.
 * @internal The compiler calls this under a base.
 */
export function baseAttrs(base: string, obj: unknown): unknown {
  if (base === '/' || !obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  return Object.fromEntries(Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, baseUrl(base, k, v)]))
}

const ATTR_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/

/**
 * A spread's attributes (#405): each key with its value as attrValue gives it, except the names written on the element
 * (`skip`, lowercase), class and style (merged with the element's own), and what a spread may never set, listed in
 * `dropped` with why: event handlers, srcdoc, invalid names, JSX names and objects or functions.
 * @internal the runtimes call this; apps write [...]="attrs".
 */
export function spreadAttrs(obj: unknown, skip: readonly string[], tag?: string): { set: [string, string | true | null][]; dropped: [string, string][] } {
  const set: [string, string | true | null][] = []
  const dropped: [string, string][] = []
  if (!obj || typeof obj !== 'object') return { set, dropped }
  for (const [key, value] of Object.entries(obj)) {
    const n = key.toLowerCase()
    // A textarea's value is its content (#1910), written there: a value attribute means nothing on it
    if (skip.includes(n) || n === 'class' || n === 'style' || (n === 'value' && tag === 'textarea')) continue
    const why = !ATTR_NAME.test(key) ? 'not an attribute name'
      // clarusjs's own markers (data-cl-e, data-cl-a, data-cl-path…): data must not spoof the runtime's wiring.
      : n.startsWith('data-cl-') || n.startsWith('cl-') ? 'reserved for clarusjs'
      : n.startsWith('on') ? 'an event handler: use (event)="…" in an island'
      : n === 'srcdoc' ? 'srcdoc is static only'
      : key === 'className' ? 'a JSX name: use class' : key === 'htmlFor' ? 'a JSX name: use for'
      : value !== null && (typeof value === 'object' || typeof value === 'function') ? 'not a value for an attribute (an object or a function)'
      : ''
    if (why) dropped.push([key, why])
    else set.push([key, attrValue(key, value, tag)])
  }
  return { set, dropped }
}

// What a parent's attributes may set on a component's root (#463): attribute-like names only, so a page's load() data or
// a layout's path never become attributes.
/**
 * What an island ships of the attributes passed to it (#830 P3): the ones its root's own bindings would overwrite in
 * the browser (`'*'`: all but style, for its own bound [...]), as `{ __cl_attrs }`, or nothing when none was passed.
 * @internal
 */
export function shipAttrs(attrs: Record<string, unknown>, names: readonly string[] | '*'): { __cl_attrs?: Record<string, unknown> } {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(attrs ?? {})) if (names === '*' ? k !== 'style' : names.includes(k)) out[k] = attrs[k]
  for (const _ in out) return { __cl_attrs: out }
  return {}
}

/** The attribute-like names a parent passes to a component's root (#463). @internal */
export const PASSED = /^(id|role|tabindex|hidden|lang|dir|style|(data|aria)-[\w:.-]+)$/

/**
 * The attributes a parent passed to a component (#463): its props with an attribute-like name that it doesn't declare
 * as an input. They land on its root element and win over the root's own attributes (#830 P3, since 0.38); style merges.
 * @internal Compiled components call this.
 */
export function passed(props: Record<string, unknown>, inputs: readonly string[], element: readonly string[] | true = []): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  // Never clarusjs's own markers (data-cl-e, data-cl-u, data-cl-path…): passed data must not spoof the runtime's wiring.
  // data-cl-persist is the author's (#783): kept across fragment swaps, it wires nothing.
  // element: an @extends component's element attributes (button's disabled, form…), passed through as well; true
  // (defAttrs()) passes every name that isn't an input, as Vue's $attrs.
  // Objects and functions are no attribute values (#825-10), as in a spread: never data-x="[object Object]". A style
  // object or array is a value: the root folds it into its own style (#825-3).
  for (const k of Object.keys(props ?? {})) { // own keys: never one added to Object.prototype (#1888)
    const v = props[k]
    if ((element === true || PASSED.test(k) || element.includes(k.toLowerCase())) && !/^data-cl-(?!persist$)/i.test(k) && !inputs.includes(k) && (v === null || k === 'style' || (typeof v !== 'object' && typeof v !== 'function'))) out[k] = v
  }
  return out
}

/**
 * Whether two values are equal as data: a checkbox list's object values (#1906), which props and state decode apart.
 * The types serialize.ts carries: dates by time, maps and sets by their entries, objects by their own keys.
 * @internal
 */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a != 'object' || typeof b != 'object' || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  if (a instanceof Date) return a.getTime() == (b as Date).getTime()
  // ponytail: entries in order, as both sides decode them from the same serialization; an order-free compare is the upgrade
  if (a instanceof Map || a instanceof Set) return a.size == (b as Set<unknown>).size && same([...a], [...(b as Set<unknown>)])
  const keys = Object.keys(a)
  return keys.length == Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}
