// clarusjs/forms: a headless forms engine. It finds a form's fields by their data-cl-path (written by the compiler
// for every [(value)]/[(checked)]), validates them (native constraints, a Standard Schema, server errors), shows each
// error on its field (its [data-cl-message] message element, aria-invalid, aria-describedby), and keeps nothing on the
// page it doesn't own. A form's values are any state: a component's or a store's.
// @see https://clarusjs.com/guide/form-validation
import { effect, onDispose, state, untrack, type Ctx, type Signal } from '../runtime/index.ts'
import { keepSlots, marked, openSlots, owner } from '../runtime/dom.ts'
import { browser } from '../runtime/env.ts'
import type { Check, Form, FormError, FormOptions, NoSchema } from './types.ts'

export type { Check, Form, FormError, FormOptions, Path, StandardSchema, Typed } from './types.ts'

type Engine<T> = Form<T> & { connect(el: Element): () => void }

const CONTAINERS = 'label, [data-cl-field], fieldset, cl-island'
const FIELDS = 'input[data-cl-path],select[data-cl-path],textarea[data-cl-path]'
// The form's own message element, errors no field shows (#857), and those named by a path a value computed from the
// others has (#1011): [data-cl-message="total"]. A field's own is unnamed.
const FORM_BOX = '[data-cl-message]:not([data-cl-message=""])'
const FLAGS = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput'] as const
let ids = 0
// #1755: the page's polite status region, made when the first form connects (there before anything is said, so it's
// heard); an error shown when a field is left is said in it once
let live: HTMLElement | undefined

const read = (value: unknown, path: string): unknown => path.split('.').reduce<any>((v, k) => (v == null ? v : v[k]), value)
const dotted = (path: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> = []) =>
  path.map((p) => String(typeof p === 'object' ? p.key : p)).join('.')

/**
 * A field's full path: the data-cl-path values of the elements around it (inside `root`), outermost first. A part
 * `@name…` is a component's @model `name`: its path is the island's data-cl-path-name (set by the parent binding it),
 * and the walk goes on from that island.
 */
/** Equal plain values, compared through objects and arrays: a form typed into and back is not dirty. */
// #1012: the value with the one at `keys` replaced by undefined, copied along the path (the original stays as it is)
/** A copy of `v` with `to` at the path (#1011): objects made along it where there are none. */
const put = (v: any, [k, ...rest]: string[], to: unknown): any => Object.assign(Array.isArray(v) ? [...v] : { ...v }, { [k!]: rest.length ? put(v?.[k!], rest, to) : to })
const blank = (v: any, [k, ...rest]: string[]): unknown =>
  v == null || typeof v != 'object' ? v : Object.assign(Array.isArray(v) ? [...v] : { ...v }, { [k!]: rest.length ? blank(v[k!], rest) : undefined })
const same = (a: unknown, b: unknown): boolean =>
  a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b) &&
    // Arrays by length too: a sparse one has fewer keys.
    Object.keys(a).length === Object.keys(b).length && (a as { length?: number }).length === (b as { length?: number }).length &&
    Object.keys(a).every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])))

function pathOf(field: Element, root: Element): string {
  const parts: string[] = []
  // Inside an island's slot range (#465), the elements up to and including that island are its own, not the path's:
  // the field belongs to the island that wrote it.
  let through = 0
  for (let el: Element | null = field; el && el !== root.parentElement; el = el.parentElement) {
    const here: Element = el
    if (through && here.localName === 'cl-island') { through--; through += openSlots(here); continue }
    if (through) { through += openSlots(here); continue }
    through += openSlots(here)
    let part = here.getAttribute('data-cl-path')
    // @x is the field's own component's @model x: the island that owns it (#465: not one holding it in a slot). That
    // island's binding can be another @model, a component passing its own on (#691: a Field wrapping a Field): again.
    let at: Element = here
    while (part?.startsWith('@')) {
      const [model, ...rest] = part.slice(1).split('.')
      const island = owner(at)
      if (!island?.hasAttribute(`data-cl-path-${model}`)) return ''
      part = [island.getAttribute(`data-cl-path-${model}`), ...rest].filter(Boolean).join('.')
      el = at = island
      through = openSlots(island)
    }
    if (part) parts.unshift(part)
  }
  return parts.join('.')
}

/**
 * A form's engine: connect it to a `<form>` with `[engine]`, and it validates the fields bound to `values` (native
 * constraints, a Standard Schema, server errors), shows each error on its field, and runs `submit` once all is valid.
 * `values`: the form's state, a component's or a store's (on the server it only renders).
 * @example
 * ```tscl
 * <script>
 *   import { form } from 'clarusjs/forms'
 *   let signup = state({ name: '', email: '' })
 *   const f = form(signup, {
 *     submit: async (v) => { const res = await post('/api/signup', v); if (!res.ok) return { errors: await res.json() } },
 *   })
 * </script>
 * <form [engine]="f" novalidate>
 *   <div data-cl-field><label>Email <input type="email" required [(value)]="signup.email"></label> <small data-cl-message></small></div>
 *   <button>Sign up</button>
 * </form>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/forms#form
 */
export function form<T extends object, Out = NoSchema, Y extends boolean = false>(values: Signal<T> | T, options: FormOptions<T, Out, Y> = {}): Form<T> {
  // On the server (a plain value from the compiler, or a store's signal in a module) it only renders.
  if (!browser || !values || typeof (values as Signal<T>).get !== 'function') return inert<T>((path) => checklistOf(options, (values as Signal<T>)?.get?.() ?? values, path))
  const signal = values as Signal<T>
  let initial = untrack(() => signal.get())
  const show = options.show ?? 'blur'
  // What changes the display; error() and friends read `version` so templates follow.
  const version = state(0)
  const pending = state(false)
  // Per field element, not per path: a row removed above shifts paths, and its touched state must not move to the next.
  let touched = new WeakSet<Element>()
  let dirty = new WeakSet<Element>()
  let checked = new WeakSet<Element>() // fields a step check showed
  const shownAll = { on: false } // after a submit
  const forced = new Set<string>() // paths of server errors, shown at once
  // Maps by path have no prototype (#860): a field named constructor or valueOf reads its own entry, not Object's.
  const none = (): any => Object.create(null)
  let server: Record<string, string> = none()
  let schemaIssues: Record<string, string[]> = none() // every schema message by path: the first is the error; issues() lists them (#1014)
  let errorsNow: Record<string, string> = none() // path → message, every source, shown or not
  // As of the last refresh (which follows every change of touched, dirty or checked): paths shown, paths left.
  let shownPaths = new Set<string>()
  let touchedPaths = new Set<string>()
  const roots = new Map<Element, number>() // covered element → how many connections
  let checkSeq = 0
  let revision = 0 // advances with every change of the values
  let failed = false // the schema threw: nothing is submitted until a check passes
  let parsed: [unknown, unknown] | undefined // the last passing check: the values it read, and the schema's output for them
  let timer: ReturnType<typeof setTimeout> | undefined
  let queued = false
  let last = initial
  const current = state('') // the step shown (multi-step forms)
  const submitting = state(false)
  const passed = new Set<string>() // steps left with next()
  let run: AbortController | undefined // the step checks running (options.steps), from next() or submit()
  let stepFailed = false // the form-level error ('') is a step check's failure: the next next() or submit() retries
  /** Before checking again: a step check's failure, said before, goes (any other server error stays). */
  const retry = () => { if (stepFailed) { delete server['']; stepFailed = false; refresh() } }
  const checking = state(false)

  const now = () => untrack(() => current.get())
  /**
   * A field's message element: the first [data-cl-message] in the nearest container around it (label,
   * [data-cl-field], fieldset, island) that has one, if that container holds no other field (a radio group's share
   * one path, so they share it). Beside the label is best: inside, it's read as the field's name.
   */
  const boxOf = (el: Element, path: string, paths: Map<Element, string>) => {
    for (let c = el.closest(CONTAINERS); c; c = c.parentElement?.closest(CONTAINERS) ?? null) {
      const box = c.querySelector<HTMLElement>('[data-cl-message=""]')
      if (!box) continue
      return [...c.querySelectorAll(FIELDS)].every((x) => x === el || paths.get(x) === path) ? box : undefined
    }
  }
  /** The path of the field an event happened on, if it's one of this form's. */
  const eventField = (e: Event) => {
    const field = (e.target as Element).closest?.(FIELDS)
    return field && [...roots.keys()].some((r) => r.contains(field)) ? field : undefined
  }
  const formBoxes = () => [...roots.keys()].flatMap((root) => [...root.querySelectorAll<HTMLElement>(FORM_BOX)])
  const fields = () => [...roots.keys()].flatMap((root) => [...root.querySelectorAll(FIELDS)].map((el) => ({ el: el as HTMLInputElement, path: pathOf(el, root), root })))
  /** Is this field's error shown (by the show rule, or because a step check or a submit showed it)? */
  const shownField = (el: Element, path: string) =>
    shownAll.on || forced.has(path) || checked.has(el) || (show === 'input' ? touched.has(el) || dirty.has(el) : show === 'blur' && touched.has(el))
  const shown = (path: string) => shownAll.on || forced.has(path) || shownPaths.has(path)

  /** A field's error: the server's, the schema's, its native constraint's, else `before` (another field's on its path). */
  const messageOf = (el: HTMLInputElement, path: string, before = '') => {
    el.setCustomValidity('')
    let native = ''
    if (!el.validity.valid) {
      const flag = FLAGS.find((f) => el.validity[f])
      native = options.messages?.[path] ?? (flag && options.messages?.[flag]) ?? el.validationMessage
    }
    const message = server[path] || schemaIssues[path]?.[0] || native || checklistOf(options, untrack(() => signal.get()), path).find((r) => !r.met)?.message || before
    // The browser agrees (and :invalid matches) when the message isn't its own.
    if (message && message !== native && message !== before) el.setCustomValidity(message)
    return message
  }
  const boxes = new WeakMap<Element, [HTMLElement | undefined, string]>() // each field's message element and path, as the last refresh found them
  let known: Element[] = [] // the fields the last refresh saw, in order
  let seen: unknown // the values the last refresh saw
  /** Recompute every field's error (sources in order of precedence) and put each on its element. */
  function refresh(): void {
    const next: Record<string, string> = none()
    const list = keepSlots(fields) // every field's path: slot counts kept across them (a long list costs one pass)
    known = list.map((f) => f.el)
    seen = untrack(() => signal.get())
    const off = skipped()
    for (const { el, path } of list) {
      if (off.has(path)) continue
      const message = messageOf(el, path, next[path])
      if (message) next[path] = message
    }
    // Errors on paths no field shows (a whole-object rule, a server error by another name) still count, and list.
    // The schema's issue on a skipped field's path: it needs a value the post won't send, the form's error (#1777 review)
    for (const path of new Set([...Object.keys(schemaIssues), ...Object.keys(server)])) if (!off.has(path)) next[path] ??= server[path] || schemaIssues[path]![0]!
      else if (schemaIssues[path]) next[''] ??= schemaIssues[path][0]!
    if (failed) next[''] ??= options.messages?.schema ?? "The form couldn't be checked. Try again."
    errorsNow = next
    shownPaths = new Set(list.filter((f) => shownField(f.el, f.path)).map((f) => f.path))
    touchedPaths = new Set(list.filter((f) => touched.has(f.el)).map((f) => f.path))
    const paths = new Map(list.map((f) => [f.el as Element, f.path]))
    for (const { el, path } of list) {
      const box = boxOf(el, path, paths)
      boxes.set(el, [box, path])
      paint(el, box, shown(path) ? errorsNow[path] ?? '' : '')
    }
    // Errors no field shows (a whole-object rule, a parent path, a schema that failed): the form's own message
    // element, [data-cl-message="form"], announced when it changes (#857)
    const have = new Set(list.map((f) => f.path))
    const named = formBoxes().map((b) => b.getAttribute('data-cl-message'))
    const loose = Object.keys(next).filter((p) => shown(p) && !have.has(p) && !named.includes(p)).map((p) => next[p]).join(' ')
    for (const box of formBoxes()) {
      const p = box.getAttribute('data-cl-message')!
      const text = p == 'form' ? loose : shown(p) ? next[p] ?? '' : ''
      if (!box.id) box.id = `cl-msg-${++ids}`
      say(box, text)
      box.tabIndex = -1
      box.setAttribute('role', 'alert')
    }
    version.set(untrack(() => version.get()) + 1)
  }

  // A message, written: a message element may hold an island's {{ error }} (#1827), whose markers must stay for it to
  // attach later: the text goes before its closing <!--]--> (an author's comment may come first), other content goes,
  // as textContent would
  const say = (box: HTMLElement, text: string) => {
    const marks = [...box.childNodes].filter((n) => n.nodeType == 8), end = marks.find((n) => (n as Comment).data == ']')
    end ? (box.replaceChildren(...marks), end.before(text)) : (box.textContent = text)
    box.hidden = !text
  }

  const said = new WeakMap<Element, string>() // what the status region last said for each field
  let leaving: Element | undefined // the field just left, until it's typed in again
  /** A field and its message element, as `message` says. */
  function paint(el: HTMLInputElement, box: HTMLElement | undefined, message: string): void {
    if (box) {
      if (!box.id) box.id = `cl-msg-${++ids}`
      const described = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
      if (!described.includes(box.id)) el.setAttribute('aria-describedby', [...described, box.id].join(' '))
      say(box, message)
    }
    if (message) el.setAttribute('aria-invalid', 'true')
    else el.removeAttribute('aria-invalid')
    if (!message) said.delete(el)
    else if (el === leaving && said.get(el) !== message) said.set(el, (live!.textContent = message))
  }

  /** Run the schema (latest check wins); resolves once its result is applied. A schema that throws or rejects fails. */
  // #1012, typed: an empty field's value is undefined for the schema and submit (the state keeps ''). Empty is the bound
  // value, '' (a radio group's options share its path: one option's own value says nothing about the group's)
  // The paths of fields in a skipped step (#1010): a native post leaves them out, so the schema checks the values without
  // them, and their own errors don't count (#1777 review)
  const skipped = () => new Set(fields().filter((f) => f.el.closest('[data-cl-step][disabled]')).map((f) => f.path))
  const typed = (v: T): T => (options.typed ? fields().reduce((o, { path }) => (read(o, path) === '' ? blank(o, path.split('.')) : o), v as unknown) : v) as T
  /** The values with the computed ones (#1011) at their paths, each computed from the values without them. */
  const computed = (v: T): T => Object.entries(options.computed ?? {}).reduce((o, [path, fn]) => put(o, path.split('.'), fn(v)), v)
  async function check(): Promise<void> {
    const schema = options.schema
    if (!schema) return
    const seq = ++checkSeq
    try {
      const input = computed([...skipped()].reduce((v, path) => blank(v, path.split('.')), typed(untrack(() => signal.get())) as unknown) as T)
      let result = schema['~standard'].validate(input)
      // A sync schema's result applies now; an async one's when it answers.
      if (result instanceof Promise) { pending.set(true); result = await result }
      if (seq !== checkSeq) return // a newer check started
      schemaIssues = none()
      failed = false
      // #857·V5: the schema's output, for submit, with the values it came from (copy-on-write: one object per change)
      parsed = result.issues ? undefined : [input, result.value]
      for (const issue of result.issues ?? []) {
        const path = dotted(issue.path)
        ;(schemaIssues[path] ??= []).push(issue.message)
      }
      pending.set(false)
      refresh()
    } catch (err) {
      // A schema that fails keeps its last issues: it's a bug to fix, not a reason to let anything through.
      if (seq === checkSeq) { pending.set(false); failed = true; refresh() }
      console.error('[clarusjs] the form schema failed', err)
    }
  }
  /** A check of the current values, done: a pending pause is cut short, and values changed meanwhile checked again. */
  async function settle(): Promise<void> {
    for (;;) {
      clearTimeout(timer)
      const start = revision
      const p = check(), seq = checkSeq // this check's number: a newer one means check again
      await p
      if (seq === checkSeq && revision === start) return
    }
  }

  // Steps: [data-cl-step][id] sections of the covered form, one shown at a time, the current one in the URL hash. A
  // disabled one (<fieldset disabled>: a branch the visitor doesn't take, #1010) is no step: hidden, passed over, and its
  // fields' errors don't count (the browser leaves its controls out of validation and of the posted data too).
  const all = () => [...roots.keys()].flatMap((root) => [...root.querySelectorAll<HTMLElement>('[data-cl-step][id]')])
  const steps = () => all().filter((s) => !(s as HTMLFieldSetElement).disabled)
  // push: a history entry for the step; 2 replaces the current one (#1842)
  function showStep(id: string, push: boolean | 2, focus?: unknown): void {
    // Another step: a step check still running is about a move that is no longer happening.
    if (run) { run.abort(); run = undefined; checking.set(false) }
    if (!steps().some((s) => s.id === id)) return // a skipped one never opens (go(), focus(): #1777 review)
    current.set(id)
    for (const step of all()) {
      step.hidden = step.id !== id
      step.toggleAttribute('data-cl-current', step.id === id)
    }
    // A history entry, no jump. Where history can't be written (a sandboxed srcdoc frame: an opaque origin), the step
    // still moves, without the hash.
    if (push && location.hash !== `#${id}`) try { history[push === 2 ? 'replaceState' : 'pushState'](null, '', `#${id}`) } catch {}
    refresh()
    if (!focus) return
    const step = steps().find((s) => s.id === id)
    // Its legend or heading, so a screen reader names the step (else its first control)
    const title = step?.querySelector<HTMLElement>('legend, h1, h2, h3, h4, h5, h6')
    if (title && !title.hasAttribute('tabindex')) title.tabIndex = -1
    ;(title ?? step?.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]'))?.focus()
  }
  /** The step in the URL, if it's one of this form's (another hash, like a heading's, isn't the form's business). */
  const hashStep = () => {
    let id = ''
    try { id = decodeURIComponent(location.hash.slice(1)) } catch {}
    return steps().find((s) => s.id === id)?.id
  }
  const onHash = () => {
    // No hash: the entry the page loaded on, before any step was pushed: the first step.
    const id = hashStep() ?? (location.hash.length > 1 ? undefined : steps()[0]?.id)
    // Focus in the step being hidden (or already lost to <body>) moves to the new one, as go() does; elsewhere it stays.
    // This form's steps only (another form's keep their focus), the step itself too (#1512 review).
    const a = document.activeElement
    if (id && id !== now()) showStep(id, false, a == document.body || steps().some((s) => s.contains(a)))
  }
  const go = (id: string) => showStep(id, true, 1)
  // A step disabled or enabled again (its condition changed): a current one that went hands over to the next step (else
  // the one before), and the schema checks again, without (or with) its fields (#1777 review)
  const watch = new MutationObserver(() => {
    const every = all(), at = every.findIndex((s) => s.id === now())
    const to = every.find((s, i) => i >= at && !(s as HTMLFieldSetElement).disabled) ?? steps().at(-1)
    if (to && to.id !== now()) showStep(to.id, false)
    check()
  })
  const errorsIn = (step: Element) => new Set(fields().filter((f) => step.contains(f.el) && shown(f.path) && errorsNow[f.path]).map((f) => f.path)).size
  const typedIn = new Set<Element>()
  /**
   * One refresh on the next microtask, for every change until then (a keystroke's input and its value write). Only
   * the fields typed in (#1752), when nothing else changed: the same fields, the values changed only at their paths.
   */
  const refreshSoon = (el?: Element) => {
    el && typedIn.add(el)
    if (!queued) {
      queued = true
      queueMicrotask(() => {
        queued = false
        const list = [...typedIn].map((el) => [el as HTMLInputElement, boxes.get(el)] as const)
        typedIn.clear()
        if (!roots.size) return
        const before = seen
        seen = untrack(() => signal.get())
        const rest = (v: unknown) => list.reduce((v, [, b]) => blank(v, b![1].split('.')), v) // the values, typed paths blanked
        // The same fields as the last refresh (not only as many, #1774 review), none of the typed ones sharing its path
        // with another (a radio group's), and the values changed only at the typed paths
        const now = fields()
        if (!list.length || list.some(([, b]) => !b || now.filter((f) => f.path == b[1])[1]) || now.length != known.length || now.some((f, i) => f.el != known[i]) || !same(rest(before), rest(seen))) return refresh()
        for (const [el, [box, path]] of list as [HTMLInputElement, [HTMLElement | undefined, string]][]) {
          const message = messageOf(el, path)
          if (message) errorsNow[path] = message
          else delete errorsNow[path]
          if (shownField(el, path)) shownPaths.add(path)
          paint(el, box, shown(path) ? message : '')
        }
        version.set(untrack(() => version.get()) + 1)
      })
    }
  }
  const checkSoon = () => {
    clearTimeout(timer)
    timer = setTimeout(check, 300)
  }

  // The values changed (a field, or code: a store, reset()): server errors on changed paths go, the schema re-checks.
  effect(() => {
    const value = signal.get()
    untrack(() => {
      // An error on a row follows the row (#860): a row still at its index stays; one that moved is found by identity.
      // A row not found keeps its index only if the length didn't change (an edit copies the row, a removal shortens
      // the list). Either way the error goes if its own value changed.
      const moved = none(), shown: string[] = []
      for (const path of Object.keys(server)) {
        let from: any = last, to: any = value
        const at = path.split('.').map((k: any) => {
          let i = k
          if (Array.isArray(from) && Array.isArray(to) && to[k] !== from[k]) {
            i = to.indexOf(from[k])
            if (i < 0 && to.length == from.length) i = k
          }
          from = from?.[k]; to = to?.[i]
          return i
        })
        const now = at.join('.')
        if (!at.includes(-1) && read(value, now) === read(last, path)) {
          moved[now] = server[path]
          if (forced.has(path)) shown.push(now)
        }
        forced.delete(path)
      }
      server = moved
      for (const path of shown) forced.add(path)
      last = value
      revision++
      // After the DOM follows the values (rows, sections added or removed), once for writes in a row.
      if (roots.size) refreshSoon()
      if (roots.size) checkSoon()
    })
  })

  const onInput = (e: Event) => {
    const field = eventField(e)
    if (!field) return
    dirty.add(field)
    if (field === leaving) leaving = undefined
    revision++
    refreshSoon(field)
    // A field showing an error is checked at once: the error goes as it's fixed, not 300 ms later, when a click below
    // it could land as the message leaves and the layout moves. A task later: an island's binding writes the value
    // after this listener (#1774 review)
    field.hasAttribute('aria-invalid') ? setTimeout(check) : checkSoon()
  }
  const onLeave = (e: Event) => {
    const field = eventField(e)
    if (!field) return
    touched.add(field)
    leaving = field
    refresh()
    check()
  }
  // Checked first, never reloading with errors. Valid and without a submit option, it posts natively (requestSubmit:
  // its button, and other listeners), past this listener.
  let native = false
  const onSubmit = (e: Event) => {
    if (native) return
    e.preventDefault()
    // On a step before the last, a submit (Enter in a field) means Next: the later steps aren't checked yet (#858).
    const list = steps(), at = list.findIndex((s) => s.id === now())
    if (at >= 0 && at < list.length - 1) return void engine.next()
    const form = e.currentTarget, by = (e as SubmitEvent).submitter
    // A task later (#859): while the browser fires submit, requestSubmit() is ignored, and a check that is only
    // microtasks would still be inside it.
    // A value changed since the check (an input in between): submit again, through this listener, checked again.
    const checked = revision
    void engine.submit().then((ok) => setTimeout(() => {
      if (!ok || options.submit || !(form instanceof HTMLFormElement) || !form.isConnected) return
      native = revision === checked
      try { form.requestSubmit(by?.isConnected ? by : null) } finally { native = false }
    }))
  }
  // A native reset button (#857): the browser would reset the fields only, so the state does it, as reset() does.
  // Controls it doesn't bind go back to their HTML defaults, as the browser would have done.
  const onReset = (e: any) => {
    e.preventDefault()
    for (const c of e.currentTarget.elements) if (!c.dataset.clPath) { 'defaultValue' in c && (c.value = c.defaultValue, c.checked = c.defaultChecked); for (const o of c.options ?? []) o.selected = o.hasAttribute('selected') }
    engine.reset()
  }
  const listeners = [['input', onInput], ['change', onInput], ['focusout', onLeave], ['submit', onSubmit], ['reset', onReset]] as const
  /**
   * Run the step checks of these steps (options.steps) on the values as they are, all at once: their errors by path,
   * null when one failed (thrown, rejected: a network error), undefined when a newer move or check superseded them.
   */
  async function stepChecks(ids: string[]): Promise<Record<string, string> | null | undefined> {
    const checks = ids.flatMap((id) => options.steps?.[id] ?? [])
    if (!checks.length) return {}
    run?.abort()
    const mine = (run = new AbortController())
    checking.set(true)
    try {
      // A value changed while the server answered: that answer is about values no longer there, so ask again.
      for (;;) {
        const sent = untrack(() => signal.get())
        const answers = await Promise.all(checks.map((check) => check(sent, { signal: mine.signal })))
        if (run !== mine) return undefined
        if (untrack(() => signal.get()) === sent) return Object.assign({}, ...answers)
      }
    } catch (err) {
      if (run !== mine) return undefined
      console.error('[clarusjs] a step check failed', err)
      return null
    } finally {
      if (run === mine) { run = undefined; checking.set(false) }
    }
  }
  /** A step check's answer, applied: its errors land like the server's (shown, on their fields). False: stay. */
  const land = (errors: Record<string, string> | null | undefined) => {
    if (errors === undefined) return false
    stepFailed = errors === null
    const found = Object.assign(none(), errors ?? { '': options.messages?.step ?? "This step couldn't be checked. Try again." })
    for (const path of skipped()) delete found[path]
    if (!Object.keys(found).length) return true
    server = Object.assign(none(), server, found)
    for (const path of Object.keys(found)) forced.add(path)
    refresh()
    // To the first field it names (its step opens): not to another step's empty field, not shown yet.
    const first = fields().find((f) => f.path in found)
    if (first) engine.focus(first.path as never)
    else toBox() // an error for no field (or a check that failed): to the form's message (#1346 review)
    return false
  }
  /**
   * Only errors no field shows: to the form's message (#857), the one in the shown step, else one in a hidden step
   * (which opens).
   */
  function toBox(): void {
    const boxes = formBoxes().filter((b) => !b.hidden)
    const box = boxes.find((b) => !b.closest('[hidden]')) ?? boxes[0]
    const step = box?.closest<HTMLElement>('[data-cl-step][id]')
    if (step?.hidden) showStep(step.id, true)
    box?.focus()
  }
  /**
   * Go to the first error (document order): its step, its field. With a [data-cl-summary] element (#1756), it lists a
   * link to each field with an error, as they are now, and takes the focus instead; hidden when there are none.
   */
  const toFirstError = () => {
    const first = fields().find((f) => errorsNow[f.path])
    const summary = [...roots.keys()].map((r) => r.querySelector<HTMLElement>('[data-cl-summary]')).find(Boolean)
    if (summary) {
      // The errors as engine.errors lists them now, each a link that focuses its field (one without an id too)
      const list = engine.errors
      summary.hidden = !list.length
      summary.tabIndex = -1
      summary.replaceChildren(...list.map(({ path, message, id }) => {
        const a = document.createElement('a')
        a.href = `#${id}`
        a.textContent = message
        a.onclick = (e) => (e.preventDefault(), engine.focus(path))
        return a
      }))
    }
    // The summary only where it's seen: not hidden, nor in a hidden step (#1774 review)
    if (first) summary?.closest('[hidden]') === null ? summary.focus() : engine.focus(first.path as never)
    else toBox()
    return !Object.keys(errorsNow).length // errors with no field count too
  }
  /** While a submit runs (#1756): aria-busy on each form, aria-disabled on its submit buttons; "false" again after. */
  const busy = (on: boolean) => {
    for (const root of roots.keys()) for (const el of [root, ...root.querySelectorAll('button:not([type]),[type=submit]')]) {
      el.setAttribute(el === root ? 'aria-busy' : 'aria-disabled', `${on}`) // "false" after: the same as none
    }
  }
  const urlEvents = ['popstate', 'hashchange']

  const engine: Engine<T> = {
    error(path) { version.get(); return shown(path) ? errorsNow[path] ?? '' : '' },
    // A server error replaces the schema's list; a native message is one
    issues(path) { const e = engine.error(path); return !e ? [] : server[path] ? [e] : schemaIssues[path] ?? [e] },
    checklist: (path) => checklistOf(options, signal.get(), path),
    get errors(): FormError<T>[] {
      version.get()
      const out: FormError[] = []
      const all = fields()
      const paths = new Map(all.map((f) => [f.el as Element, f.path]))
      for (const { el, path } of all) {
        if (out.some((e) => e.path === path) || !shown(path) || !errorsNow[path]) continue
        out.push({ path, message: errorsNow[path]!, id: boxOf(el, path, paths)?.id || el.id, step: el.closest('[data-cl-step]')?.id ?? null })
      }
      // Errors no field shows, after the rest.
      for (const [path, message] of Object.entries(errorsNow)) {
        if (!all.some((f) => f.path === path) && (shownAll.on || forced.has(path))) out.push({ path, message, id: formBoxes().find((b) => b.getAttribute('data-cl-message') == path)?.id ?? '', step: null })
      }
      return out as FormError<T>[]
    },
    touched(path) { version.get(); return touchedPaths.has(path) },
    changed(path) { return read(signal.get(), path) !== read(initial, path) },
    get dirty() { return !same(signal.get(), initial) },
    shown(path) { version.get(); return shown(path) },
    get valid() { version.get(); return !Object.keys(errorsNow).length },
    get pending() { return pending.get() || checking.get() },
    // New errors replace a step check's failure too: a later retry() must not delete what they say at ''.
    setErrors(errors) { server = Object.assign(none(), errors); stepFailed = false; for (const path of Object.keys(errors)) forced.add(path); refresh() },
    focus(path) {
      const group = fields().filter((f) => f.path === path).map((f) => f.el)
      const el = group.find((x) => x.checked) ?? group[0]
      const step = el?.closest<HTMLElement>('[data-cl-step][id]')
      if (step?.hidden) showStep(step.id, true) // open the step it's in
      el?.focus()
    },
    get step() { return current.get() },
    get steps() {
      version.get()
      const shownStep = current.get()
      return steps().map((s) => { const errors = errorsIn(s); return { id: s.id, current: s.id === shownStep, done: passed.has(s.id) && !errors, errors } })
    },
    async next() {
      const list = steps()
      const at = list.findIndex((s) => s.id === now())
      const step = list[at]
      if (!step) return false
      retry()
      for (const f of fields()) if (step.contains(f.el)) checked.add(f.el) // this step's errors show now
      await settle()
      refresh()
      // The step's fields as they are now: rows may have moved while the check ran.
      const bad = fields().find((f) => step.contains(f.el) && errorsNow[f.path])
      if (bad) { bad.el.focus(); return false }
      // Its own checks pass: now the remote one (is this username taken?), if the step has one.
      if (!land(await stepChecks([step.id]))) return false
      passed.add(step.id)
      if (list[at + 1]) go(list[at + 1]!.id)
      return true
    },
    back() {
      const list = steps()
      const prev = list[list.findIndex((s) => s.id === now()) - 1]
      if (prev) go(prev.id)
    },
    go,
    get submitting() { return submitting.get() },
    // Follows submitting (set as an attempt starts) and version (reset() refreshes)
    get submitted() { submitting.get(); version.get(); return shownAll.on },
    async submit() {
      if (untrack(() => submitting.get())) return false // one at a time, from the first check on
      shownAll.on = true // every error shows from now on; submitted, as submitting tells its readers
      submitting.set(true)
      busy(true)
      try {
        retry()
        // A server error no field has (#1828): no change to a field clears it, so a new attempt does
        const bound = new Set(fields().map((f) => f.path))
        for (const p in server) if (!bound.has(p)) delete server[p]
        await settle()
        refresh()
        if (!toFirstError()) return false
        // Every step's remote check, once: a value may have changed since its step was left.
        if (!land(await stepChecks(steps().map((s) => s.id)))) return false
        // With remote step checks, a value may have changed while they ran: the schema checks the values again (settle()
        // waits until they stop changing), so parsed is its output for what is sent
        if (options.steps) {
          await settle()
          if (!toFirstError()) return false
        }
        const sent = untrack(() => signal.get())
        const values = computed(typed(sent))
        const answer = await options.submit?.(values as never, (parsed ? parsed[1] : values) as never)
        // Errors for values changed while the server answered are about values no longer there: dropped.
        const now = untrack(() => signal.get())
        const errors = Object.entries(answer?.errors ?? {}).filter(([path]) => !path || read(now, path) === read(sent, path))
        if (errors.length) {
          engine.setErrors(Object.fromEntries(errors))
          return toFirstError()
        }
        return true
      } finally {
        submitting.set(false)
        busy(false)
      }
    },
    reset(next) {
      if (next !== undefined) initial = next // new values become the starting point
      touched = new WeakSet(); dirty = new WeakSet(); checked = new WeakSet(); forced.clear(); server = none(); shownAll.on = false
      signal.set(initial)
      refresh()
    },
    connect(el) {
      // What a connection covers: the <form> around it (or the element itself), once however many connect to it.
      const root = el.closest('form') ?? el
      const count = roots.get(root) ?? 0
      roots.set(root, count + 1)
      if (!live?.isConnected) { // again once a swap or a test removed it
        live = document.body.appendChild(document.createElement('div'))
        live.setAttribute('role', 'status')
        live.dataset.clLive = ''
        live.style.cssText = 'position:fixed;clip-path:inset(50%)' // unseen, still read
      }
      if (!count) {
        if (root instanceof HTMLFormElement) root.noValidate = true
        for (const [type, fn] of listeners) root.addEventListener(type, fn)
        watch.observe(root, { attributeFilter: ['disabled'], subtree: true })
        if (roots.size === 1) for (const type of urlEvents) addEventListener(type, onHash)
        const list = steps()
        if (list.length) {
          root.setAttribute('data-cl-steps', '')
          const opened = hashStep()
          showStep(opened || now() || list[0]!.id, false)
          // #1842: a reload or a link on a later step, with an earlier one not valid (its values were lost): that one
          // opens instead, the hash replaced so Back doesn't lead past it. Unless the visitor moved on meanwhile.
          if (opened) settle().then(() => {
            const s = steps(), bad = s.find((x) => fields().some((f) => x.contains(f.el) && errorsNow[f.path]))
            if (now() === opened && bad && s.indexOf(bad) < s.findIndex((x) => x.id === opened)) showStep(bad.id, 2)
          })
        }
        refresh()
        check()
      }
      return () => {
        const left = (roots.get(root) ?? 1) - 1
        if (left) return void roots.set(root, left)
        roots.delete(root)
        for (const [type, fn] of listeners) root.removeEventListener(type, fn)
        if (!roots.size) {
          watch.disconnect()
          for (const type of urlEvents) removeEventListener(type, onHash)
          clearTimeout(timer) // nothing left to check
        }
      }
    },
  }
  return engine
}

/** [engine]="f" (compiled): connect the element marked data-cl-form="index" to its form until the island goes. @internal */
export function connect(ctx: Ctx, index: number, get: () => Form<any>): void {
  const el = marked(ctx, "form" + index)
  const engine = get() as Engine<any>
  if (el && typeof engine.connect === 'function') onDispose(engine.connect(el))
}

/** A field's rules, each met or not by the values (#1107). */
const checklistOf = (options: FormOptions<any, any, any>, values: any, path: string): Check[] =>
  (options.rules?.[path] ?? []).map(([message, test]) => ({ message, met: test(read(values, path), values) }))

/** A form while rendering on the server: nothing to show yet, but its requirement lists. */
function inert<T>(checklist: Form<T>['checklist']): Form<T> {
  return {
    error: () => '', issues: () => [], checklist, errors: [], touched: () => false, changed: () => false, dirty: false, shown: () => false, valid: true, pending: false,
    setErrors() {}, focus() {}, reset() {}, step: '', steps: [], next: async () => false, back() {}, go() {},
    submitting: false, submitted: false, submit: async () => false,
  }
}
