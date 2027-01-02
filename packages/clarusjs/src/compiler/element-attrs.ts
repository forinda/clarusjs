// The attributes of each element a component may stand for (@extends), with their TypeScript types for check. The
// compiler passes their names through to the root; check types a parent's attributes by them. From the HTML spec's
// attribute lists. ponytail: a fixed set of form, link and media elements; add one when a component needs it.

import { isUrlAttr } from '../runtime/attrs.ts'

const B = 'boolean'
const S = 'string'
const N = 'string | number'
const union = (...values: string[]) => values.map((v) => JSON.stringify(v)).join(' | ')

/** Attributes every element takes, beyond what any component's root already takes (id, role, aria-*, data-*…). */
const GLOBAL: Record<string, string> = {
  title: S, accesskey: S, autofocus: B, inert: B, popover: `${union('auto', 'manual', 'hint')} | ''`, spellcheck: `${B} | ${union('true', 'false')}`,
  translate: union('yes', 'no'), draggable: union('true', 'false'), contenteditable: `${B} | ${union('true', 'false', 'plaintext-only')}`,
  enterkeyhint: union('enter', 'done', 'go', 'next', 'previous', 'search', 'send'), inputmode: union('none', 'text', 'decimal', 'numeric', 'tel', 'search', 'email', 'url'),
  autocapitalize: union('off', 'none', 'on', 'sentences', 'words', 'characters'),
}
const FORM_FIELD: Record<string, string> = { disabled: B, form: S, name: S }
const SUBMIT: Record<string, string> = { formaction: S, formenctype: S, formmethod: union('get', 'post', 'dialog'), formnovalidate: B, formtarget: S }

/**
 * Each supported element's own attributes (lowercase names) and their types.
 * @internal The compiler and check read it.
 */
export const ELEMENT_ATTRS: Record<string, Record<string, string>> = {
  button: { ...FORM_FIELD, ...SUBMIT, type: union('submit', 'reset', 'button'), value: N, popovertarget: S, popovertargetaction: union('toggle', 'show', 'hide'), command: S, commandfor: S },
  input: {
    ...FORM_FIELD, ...SUBMIT, type: S, value: N, checked: B, placeholder: S, required: B, readonly: B, multiple: B, min: N, max: N, step: N,
    minlength: N, maxlength: N, pattern: S, size: N, accept: S, alt: S, src: S, width: N, height: N, list: S, autocomplete: S, dirname: S, capture: S,
    popovertarget: S, popovertargetaction: union('toggle', 'show', 'hide'),
  },
  textarea: { ...FORM_FIELD, value: S, placeholder: S, required: B, readonly: B, rows: N, cols: N, minlength: N, maxlength: N, wrap: union('soft', 'hard', 'off'), autocomplete: S, dirname: S },
  select: { ...FORM_FIELD, value: S, required: B, multiple: B, size: N, autocomplete: S },
  option: { disabled: B, label: S, selected: B, value: N },
  a: { href: S, target: S, download: `${S} | ${B}`, rel: S, hreflang: S, type: S, referrerpolicy: S, ping: S },
  img: { src: S, alt: S, srcset: S, sizes: S, width: N, height: N, loading: union('eager', 'lazy'), decoding: union('sync', 'async', 'auto'), fetchpriority: union('high', 'low', 'auto'), crossorigin: S, referrerpolicy: S, usemap: S, ismap: B },
  form: { action: S, method: union('get', 'post', 'dialog'), enctype: S, target: S, novalidate: B, autocomplete: union('on', 'off'), name: S, rel: S, 'accept-charset': S },
  label: { for: S },
  details: { open: B, name: S },
  dialog: { open: B, closedby: union('any', 'closerequest', 'none') },
}

/** The attributes `@extends tag` passes through: the element's and the global ones. */
export function extendedAttrs(tag: string): Record<string, string> {
  return { ...GLOBAL, ...knownElement(tag) }
}

/** `ELEMENT_ATTRS[tag]` by own key only: `constructor` or `toString` is not an element clarusjs knows. */
export function knownElement(tag: string): Record<string, string> | undefined {
  return Object.hasOwn(ELEMENT_ATTRS, tag) ? ELEMENT_ATTRS[tag] : undefined
}

// #831: DOM properties a binding sets in the browser, by tag: their attribute doesn't control them once the page has
// loaded (a picked option, a media element's muted) or at all (`only`). The server still writes the attribute.
const PROPERTIES: Record<string, string[]> = { input: ['indeterminate'], option: ['selected'], audio: ['muted', 'srcObject'], video: ['muted', 'srcObject'] }

/**
 * The property `[name]` on `<tag>` sets in the browser, if any (#831): a known DOM one (`only`: it has no attribute),
 * or on a custom element (a tag with a -) its own, for an object or a function (`custom`). Not a URL attribute (its
 * value goes through the URL check), data-*, aria-*, class, style, value or checked (their own handling).
 * @internal
 */
export function propertyOf(tag: string, name: string): { name: string; only?: true; custom?: true } | undefined {
  const lower = tag.toLowerCase()
  const known = (Object.hasOwn(PROPERTIES, lower) ? PROPERTIES[lower] : undefined)?.find((p) => p.toLowerCase() === name.toLowerCase())
  if (known) return { name: known, ...(known === 'indeterminate' || known === 'srcObject' ? { only: true as const } : {}) }
  if (tag.includes('-') && !isUrlAttr(name) && !/^(data-|aria-|(value|checked|class|style)$)/i.test(name)) return { name, custom: true }
  return undefined
}

const words = (s: string) => s.split(' ')

// #2206: HTML's obsolete presentational attributes (WHATWG §16.2), by element. Not conforming, but browsers still apply
// them (§15, Rendering) and HTML email relies on them: attribute-name lets them be, on their own elements only.
const ALIGN = 'align'
const CELL = 'align valign char charoff bgcolor'
const OBSOLETE_BY: Record<string, string> = {
  table: 'border cellpadding cellspacing bgcolor align frame rules summary width height',
  col: 'align valign char charoff width', colgroup: 'align valign char charoff width',
  tr: CELL, thead: CELL, tbody: CELL, tfoot: CELL,
  td: `${CELL} nowrap axis background width height border abbr scope`, th: `${CELL} nowrap axis background width height border`,
  caption: ALIGN, legend: ALIGN, p: ALIGN, div: ALIGN, h1: ALIGN, h2: ALIGN, h3: ALIGN, h4: ALIGN, h5: ALIGN, h6: ALIGN, input: 'align hspace vspace border',
  img: 'border hspace vspace align longdesc lowsrc name', iframe: 'frameborder scrolling marginheight marginwidth longdesc allowtransparency align',
  body: 'bgcolor text link vlink alink background marginheight marginwidth leftmargin topmargin rightmargin bottommargin',
  html: 'manifest version', head: 'profile', meta: 'scheme', area: 'nohref',
  a: 'rev methods urn charset shape coords name', link: 'rev methods urn charset target',
  br: 'clear', hr: 'noshade size width color align', ul: 'compact type', ol: 'compact', dl: 'compact', menu: 'compact', li: 'type', pre: 'width',
  font: 'face size color', basefont: 'face size color',
  object: 'archive classid code codebase codetype declare standby border hspace vspace align typemustmatch', embed: 'hspace vspace align name',
  marquee: 'behavior bgcolor direction height hspace loop scrollamount scrolldelay truespeed vspace width',
}
const OBSOLETE = new Map(Object.entries(OBSOLETE_BY).map(([tag, names]) => [tag, new Set(words(names))]))
/** @internal An obsolete attribute browsers still apply on `tag` (#2206). */
export const obsoleteAttr = (tag: string, name: string): boolean => !!OBSOLETE.get(tag)?.has(name)

// #2220: attributes HTML gives only to some elements (its attribute index), reported on the plain elements below,
// where they mean nothing. Elements with no meaning of their own, not a list of every element: a table cell's or
// a list item's attributes stay unchecked there.
const OWNERS: Record<string, string> = {
  href: 'a area link base', src: 'img script iframe video audio source track embed input', checked: 'input', alt: 'img area input',
  for: 'label output', colspan: 'td th', rowspan: 'td th', headers: 'td th', selected: 'option', download: 'a area',
  disabled: 'button input select textarea fieldset optgroup option link', action: 'form', method: 'form', placeholder: 'input textarea',
  required: 'input select textarea', readonly: 'input textarea', multiple: 'input select', srcset: 'img source', controls: 'audio video',
  autoplay: 'audio video', poster: 'video', maxlength: 'input textarea', minlength: 'input textarea',
}
const PLAIN = new Set(words('div span p section article header footer main nav aside h1 h2 h3 h4 h5 h6 strong em b i u s small mark figure figcaption address hgroup search'))
/** @internal The elements `name` belongs to, when `tag` is a plain element that doesn't take it (#2220). */
export function ownersOf(tag: string, name: string): string[] | undefined {
  return PLAIN.has(tag) && Object.hasOwn(OWNERS, name) ? words(OWNERS[name]!) : undefined
}

/** @internal Every HTML attribute name (#831). ponytail: one list for all elements; one per element if needed. */
export const HTML_ATTRS = new Set([...Object.keys(GLOBAL), ...Object.values(ELEMENT_ATTRS).flatMap(Object.keys), ...words('abbr allow allowfullscreen alpha anchor as async ' +
  'autocorrect autoplay blocking charset cite class color colorspace colspan content controls coords data datetime default defer dir exportparts headers hidden high http-equiv id ' +
  'imagesizes imagesrcset integrity interestfor is itemid itemprop itemref itemscope itemtype kind lang loop low media muted nomodule nonce optimum part playsinline poster preload ' +
  'property reversed role rowspan sandbox scope shadowrootclonable shadowrootdelegatesfocus shadowrootmode shadowrootserializable shape slot span srcdoc srclang start style tabindex ' +
  'writingsuggestions xmlns ' +
  // #2207: other specs' attributes on HTML elements: RDFa 1.1, Picture-in-Picture, Remote Playback, File and Directory
  // Entries, the switch control, iframe credentialless and csp, Element Timing, Attribution Reporting, VirtualKeyboard,
  // heading levels and scoped custom element registries
  'prefix vocab typeof resource about datatype inlist controlslist disablepictureinpicture disableremoteplayback webkitdirectory ' +
  'switch credentialless csp elementtiming attributionsrc virtualkeyboardpolicy headingoffset headingreset shadowrootcustomelementregistry')])

const TF = `${B} | ${union('true', 'false')}`, TFU = `${TF} | "undefined"`, TRI = `${TFU} | "mixed"`
/** @internal ARIA 1.3's attributes (no `aria-`) and their values' types (#831). */
export const ARIA: Record<string, string> = {
  ...Object.fromEntries(words('atomic busy disabled modal multiline multiselectable readonly required').map((k) => [k, TF])),
  ...Object.fromEntries(words('expanded hidden selected grabbed').map((k) => [k, TFU])),
  ...Object.fromEntries(words('colcount colindex colspan level posinset rowcount rowindex rowspan setsize valuemax valuemin valuenow').map((k) => [k, 'number | `${number}`'])),
  ...Object.fromEntries(words('actions activedescendant braillelabel brailleroledescription colindextext controls describedby description details dropeffect errormessage flowto ' +
    'keyshortcuts label labelledby owns placeholder relevant roledescription rowindextext valuetext').map((k) => [k, N])),
  checked: TRI, pressed: TRI, current: `${TF} | ${union('page', 'step', 'location', 'date', 'time')}`, haspopup: `${TF} | ${union('menu', 'listbox', 'tree', 'grid', 'dialog')}`,
  invalid: `${TF} | ${union('grammar', 'spelling')}`, live: union('off', 'polite', 'assertive'), autocomplete: union('inline', 'list', 'both', 'none'),
  orientation: union('horizontal', 'vertical', 'undefined'), sort: union('ascending', 'descending', 'none', 'other'),
}

/** @internal ARIA's roles, not the abstract ones (`doc-*`, `graphics-*` go by prefix). */
export const ROLES = words('alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox comment complementary contentinfo ' +
  'definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img image insertion link list listbox listitem log main mark marquee ' +
  'math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader ' +
  'scrollbar search searchbox sectionfooter sectionheader separator slider spinbutton status strong subscript suggestion superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip ' +
  'tree treegrid treeitem')
