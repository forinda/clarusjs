// mountForm(): a form's HTML mounted and connected to the engine, driven as a user would, for unit tests (#1759).
// Tests only, in a DOM (happy-dom or jsdom): no browser bundle imports it.
import { effect, onDispose, scope, state, type Signal } from '../runtime/index.ts'
import { form } from './index.ts'
import type { Form, FormOptions, NoSchema } from './types.ts'

/**
 * A form mounted by `mountForm()`.
 * @stability experimental
 * @see https://clarusjs.com/reference/forms#testing-a-form
 */
export type MountedForm<T> = {
  /** The engine, as `form()` returned it. */
  form: Form<T>
  /** The form's values. */
  values: Signal<T>
  /** The element the HTML was mounted in (in `document.body`). */
  root: HTMLElement
  /** The first field whose `data-cl-path` is `path` (throws when there's none). */
  field(path: string): HTMLInputElement
  /** Type `value` into the field, as `[(value)]` would: the field and the values change, then `input` fires. A boolean checks a checkbox. */
  type(path: string, value: string | boolean): void
  /** Leave the field (`focusout`): its error shows, by the form's `show` rule, and the schema checks. */
  leave(path: string): void
  /** The form's `submit()`. */
  submit(): Promise<boolean>
  /** Wait for the refresh and checks a change set off (a task later). The schema's 300 ms pause after typing isn't waited for: leave the field, submit, or use fake timers. */
  flush(): Promise<void>
  /** Disconnect the engine and remove the HTML. */
  dispose(): void
}

const at = (v: any, path: string) => path.split('.').reduce((o, k) => o?.[k], v)
/** What a number or range input's [(value)] writes (the compiler's rule): a number, or the text when it isn't one. */
const written = (el: HTMLInputElement, value: unknown) =>
  (el.type == 'number' || el.type == 'range') && !isNaN(parseFloat(el.value)) ? parseFloat(el.value) : value
const put = (v: any, [k, ...rest]: string[], value: unknown): any =>
  Object.assign(Array.isArray(v) ? [...v] : { ...v }, { [k!]: rest.length ? put(v?.[k!], rest, value) : value })

/**
 * Mount `html` (fields marked `data-cl-path`, as the compiler writes for `[(value)]`) in `document.body` and connect
 * a form over `values` to its first `<form>` (else to all of it). Needs a DOM: in Vitest,
 * `// @vitest-environment happy-dom`. Paths are matched as written on each field, not composed from nested ones.
 * @since 0.37.0
 * @stability experimental
 * @see https://clarusjs.com/reference/forms#testing-a-form
 * @example
 * import { expect } from 'vitest'
 * const m = mountForm('<form><input required data-cl-path="email"> <small data-cl-message></small></form>', { email: '' })
 * m.leave('email')
 * expect(m.form.error('email')).not.toBe('')
 */
export function mountForm<T extends object, Out = NoSchema, Y extends boolean = false>(html: string, values: T | Signal<T>, options: FormOptions<T, Out, Y> = {}): MountedForm<T> {
  if (typeof document == 'undefined') throw new Error('mountForm() needs a DOM: add // @vitest-environment happy-dom to the test file')
  const root = document.body.appendChild(document.createElement('div'))
  root.innerHTML = html
  const v = (typeof (values as Signal<T>).get == 'function' ? values : state(values as T)) as Signal<T>
  let f!: Form<T>
  const stop = scope(() => {
    f = form(v, options)
    // The controls follow the values, as [(value)] bindings do: the values given, a reset(), code's writes
    effect(() => {
      const values = v.get()
      for (const x of root.querySelectorAll<HTMLInputElement>('[data-cl-path]')) {
        const value = at(values, x.dataset.clPath!)
        if (x.type == 'checkbox') x.checked = !!value
        else if (x.type == 'radio') x.checked = x.value == String(value)
        else if (x.value != String(value ?? '')) x.value = String(value ?? '')
      }
    })
    onDispose((f as Form<T> & { connect(el: Element): () => void }).connect(root.querySelector('form') ?? root))
  })
  const field = (path: string) => {
    const el = root.querySelector<HTMLInputElement>(`[data-cl-path="${CSS.escape(path)}"]`)
    if (!el) throw new Error(`mountForm(): no field with data-cl-path="${path}"`)
    return el
  }
  return {
    form: f, values: v, root, field,
    type(path, value) {
      const el = field(path)
      for (const x of root.querySelectorAll<HTMLInputElement>(`[data-cl-path="${CSS.escape(path)}"]`)) {
        if (x.type == 'checkbox') x.checked = !!value
        else if (x.type == 'radio') x.checked = x.value == value
        else x.value = String(value)
      }
      v.set(put(v.get(), path.split('.'), written(el, value)))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    leave: (path) => void field(path).dispatchEvent(new FocusEvent('focusout', { bubbles: true })),
    submit: () => f.submit(),
    flush: () => new Promise((r) => setTimeout(r, 0)),
    dispose() { stop(); root.remove() },
  }
}
