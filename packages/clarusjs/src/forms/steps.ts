// clarusjs/forms/steps: the multi-step part of the forms engine, its own module so a form without steps never loads it.
// The compiler imports it with an island whose template has [engine] and data-cl-step; the engine imports it itself when
// it finds steps that came from elsewhere (another component's template). Importing it registers it (registerSteps).
// Steps: [data-cl-step][id] sections of the covered form, one shown at a time, the current one in the URL hash. A
// disabled one (<fieldset disabled>: a branch the visitor doesn't take, #1010) is no step: hidden, passed over, and its
// fields' errors don't count (the browser leaves its controls out of validation and of the posted data too).
// @internal
import { untrack } from '../runtime/index.ts'
import { registerSteps, type StepCore, type StepKit } from './index.ts'

// Hidden wins over a step's own display rule (fieldset { display: grid } beats the browser's [hidden], #2146): one
// sheet on the document, from the first form with steps, kept across head swaps as the loader's is
let guarded = false

function steps(c: StepCore): StepKit {
  if (!guarded) {
    guarded = true
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('[data-cl-step][hidden]{display:none!important}')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }
  const { roots, current, checking } = c
  const passed = new Set<string>() // steps left with next()
  let run: AbortController | undefined // the step checks running (options.steps), from next() or submit()
  let listening = false
  const now = () => untrack(() => current.get())
  const all = () => [...roots.keys()].flatMap((root) => [...root.querySelectorAll<HTMLElement>('[data-cl-step][id]')])
  const list = () => all().filter((s) => !(s as HTMLFieldSetElement).disabled)
  // push: a history entry for the step; 2 replaces the current one (#1842)
  function show(id: string, push: boolean | 2, focus?: unknown): void {
    // Another step: a step check still running is about a move that is no longer happening.
    if (run) { run.abort(); run = undefined; checking.set(false) }
    if (!list().some((s) => s.id === id)) return // a skipped one never opens (go(), focus(): #1777 review)
    current.set(id)
    for (const step of all()) {
      step.hidden = step.id !== id
      step.toggleAttribute('data-cl-current', step.id === id)
    }
    // A history entry, no jump. Where history can't be written (a sandboxed srcdoc frame: an opaque origin), the step
    // still moves, without the hash.
    if (push && location.hash !== `#${id}`) try { history[push === 2 ? 'replaceState' : 'pushState'](null, '', `#${id}`) } catch {}
    c.refresh()
    if (!focus) return
    const step = list().find((s) => s.id === id)
    // Its legend or heading, so a screen reader names the step (else its first control)
    const title = step?.querySelector<HTMLElement>('legend, h1, h2, h3, h4, h5, h6')
    if (title && !title.hasAttribute('tabindex')) title.tabIndex = -1
    ;(title ?? step?.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]'))?.focus()
  }
  /** The step in the URL, if it's one of this form's (another hash, like a heading's, isn't the form's business). */
  const hashStep = () => {
    let id = ''
    try { id = decodeURIComponent(location.hash.slice(1)) } catch {}
    return list().find((s) => s.id === id)?.id
  }
  const onHash = () => {
    // No hash: the entry the page loaded on, before any step was pushed: the first step.
    const id = hashStep() ?? (location.hash.length > 1 ? undefined : list()[0]?.id)
    // Focus in the step being hidden (or already lost to <body>) moves to the new one, as go() does; elsewhere it stays.
    // This form's steps only (another form's keep their focus), the step itself too (#1512 review).
    const a = document.activeElement
    if (id && id !== now()) show(id, false, a == document.body || list().some((s) => s.contains(a)))
  }
  const go = (id: string) => show(id, true, 1)
  // A step disabled or enabled again (its condition changed): a current one that went hands over to the next step (else
  // the one before), and the schema checks again, without (or with) its fields (#1777 review)
  const watch = new MutationObserver(() => {
    const every = all(), at = every.findIndex((s) => s.id === now())
    const to = every.find((s, i) => i >= at && !(s as HTMLFieldSetElement).disabled) ?? list().at(-1)
    if (to && to.id !== now()) show(to.id, false)
    c.check()
  })
  const errorsIn = (step: Element) => new Set(c.fields().filter((f) => step.contains(f.el) && c.shown(f.path) && c.errors()[f.path]).map((f) => f.path)).size
  /**
   * Run the step checks of these steps (options.steps) on the values as they are, all at once: their errors by path,
   * null when one failed (thrown, rejected: a network error), undefined when a newer move or check superseded them.
   */
  async function stepChecks(ids: string[]): Promise<Record<string, string> | null | undefined> {
    const checks = ids.flatMap((id) => c.options.steps?.[id] ?? [])
    if (!checks.length) return {}
    run?.abort()
    const mine = (run = new AbortController())
    checking.set(true)
    try {
      // A value changed while the server answered: that answer is about values no longer there, so ask again.
      for (;;) {
        const sent = untrack(() => c.signal.get())
        const answers = await Promise.all(checks.map((check) => check(sent, { signal: mine.signal })))
        if (run !== mine) return undefined
        if (untrack(() => c.signal.get()) === sent) return Object.assign({}, ...answers)
      }
    } catch (err) {
      if (run !== mine) return undefined
      console.error('[clarusjs] a step check failed', err)
      return null
    } finally {
      if (run === mine) { run = undefined; checking.set(false) }
    }
  }
  return {
    show,
    go,
    list: () => {
      const shownStep = current.get()
      return list().map((s) => { const errors = errorsIn(s); return { id: s.id, current: s.id === shownStep, done: passed.has(s.id) && !errors, errors } })
    },
    // On a step before the last, a submit (Enter in a field) means Next: the later steps aren't checked yet (#858).
    before: () => { const l = list(), at = l.findIndex((s) => s.id === now()); return at >= 0 && at < l.length - 1 },
    checkAll: async () => c.land(await stepChecks(list().map((s) => s.id))),
    async next() {
      const l = list()
      const at = l.findIndex((s) => s.id === now())
      const step = l[at]
      if (!step) return false
      c.retry()
      for (const f of c.fields()) if (step.contains(f.el)) c.mark(f.el) // this step's errors show now
      await c.settle()
      c.refresh()
      // The step's fields as they are now: rows may have moved while the check ran.
      const bad = c.fields().find((f) => step.contains(f.el) && c.errors()[f.path])
      if (bad) { bad.el.focus(); return false }
      // Its own checks pass: now the remote one (is this username taken?), if the step has one.
      if (!c.land(await stepChecks([step.id]))) return false
      passed.add(step.id)
      if (l[at + 1]) go(l[at + 1]!.id)
      return true
    },
    back() {
      const l = list()
      const prev = l[l.findIndex((s) => s.id === now()) - 1]
      if (prev) go(prev.id)
    },
    connect(root) {
      watch.observe(root, { attributeFilter: ['disabled'], subtree: true })
      if (!listening) for (const type of ['popstate', 'hashchange']) addEventListener(type, onHash)
      listening = true
      const l = list()
      if (!l.length) return
      root.setAttribute('data-cl-steps', '')
      const opened = hashStep()
      show(opened || now() || l[0]!.id, false)
      // #1842: a reload or a link on a later step, with an earlier one not valid (its values were lost): that one
      // opens instead, the hash replaced so Back doesn't lead past it. Unless the visitor moved on meanwhile.
      if (opened) c.settle().then(() => {
        const s = list(), bad = s.find((x) => c.fields().some((f) => x.contains(f.el) && c.errors()[f.path]))
        if (now() === opened && bad && s.indexOf(bad) < s.findIndex((x) => x.id === opened)) show(bad.id, 2)
      })
    },
    stop() {
      watch.disconnect()
      listening = false
      for (const type of ['popstate', 'hashchange']) removeEventListener(type, onHash)
    },
  }
}

registerSteps(steps)
