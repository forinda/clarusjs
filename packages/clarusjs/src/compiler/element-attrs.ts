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
 */
export function propertyOf(tag: string, name: string): { name: string; only?: true; custom?: true } | undefined {
  const lower = tag.toLowerCase()
  const known = (Object.hasOwn(PROPERTIES, lower) ? PROPERTIES[lower] : undefined)?.find((p) => p.toLowerCase() === name.toLowerCase())
  if (known) return { name: known, ...(known === 'indeterminate' || known === 'srcObject' ? { only: true as const } : {}) }
  if (tag.includes('-') && !isUrlAttr(name) && !/^(data-|aria-|(value|checked|class|style)$)/i.test(name)) return { name, custom: true }
  return undefined
}
