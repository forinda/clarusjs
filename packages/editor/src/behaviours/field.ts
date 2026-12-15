// The progressive field as a behaviour (#1152): a server <textarea> (typing, and posting a form, work with no
// JavaScript) that becomes an editor with the extensions the app passes, carrying over the text and caret. What
// <editor-field> does, for an island of the app's own: an island's props can't carry extensions (functions).
import { effect } from 'clarusjs/runtime'
import type { Editor, EditorOptions } from '../core/editor.ts'
import { plainText } from '../core/plain-text.ts'
import { editor, editorOf } from './editor.ts'

/**
 * editorField()'s options: the editor's own, with the field's value and events.
 * @see https://clarusjs.com/guide/editor-composer#your-own-field
 */
export type FieldOptions = Omit<EditorOptions, 'value' | 'text' | 'caret' | 'onSend' | 'label'> & {
  /** The rich value the server rendered as the textarea's text: used when nothing was typed before it ran. */
  value?: string | object
  /** Its accessible name; defaults to the textarea's aria-label. */
  label?: string
  /** Called with the value on Enter (or Send): false keeps the text and posts nothing. */
  onSend?(value: string | object): boolean | void
  /** Called with the value after every change to the document. */
  onChange?(value: string | object): void
  /** Called with the running editor; what it returns runs when the field stops. */
  ready?(editor: Editor): void | (() => void)
}

/**
 * Turns a server-rendered `<textarea>` into an editor, for `[use]`; returns the dispose (which puts the textarea back).
 * The editor's box takes the textarea's id and `data-part`, so the parts that name it (`field="id"`) find it. With a
 * `name`, in a form, it posts the value under that name and its format under `<name>-format` (an input of that name
 * is updated, or added); a send checks the form's validity, calls `onSend`, posts the form, then clears.
 * @example
 * <textarea id="msg" name="msg" data-part="editor" aria-label="Message"
 *   [use]="(t) => editorField(t, { extensions: slackKit(), format: 'json', onSend: post })"></textarea>
 * @see https://clarusjs.com/guide/editor-composer#your-own-field
 */
export function editorField(textarea: HTMLTextAreaElement, options: FieldOptions): () => void {
  const { value: rich, onSend, onChange, ready, label, ...rest } = options
  const format = options.format
  const name = textarea.name
  const form = textarea.form
  const focused = document.activeElement === textarea
  const caret = textarea.selectionStart
  const typed = textarea.value
  const untouched = rich !== undefined && typed === plainText(rich, format)

  const box = document.createElement('div')
  box.id = textarea.id
  if (textarea.dataset.part) box.dataset.part = textarea.dataset.part
  textarea.removeAttribute('id')
  textarea.replaceWith(box)

  // what the form posts: the value under the name, its format under <name>-format
  const added: HTMLInputElement[] = []
  const hiddenInput = (n: string) => {
    const found = form?.querySelector<HTMLInputElement>(`input[type=hidden][name="${CSS.escape(n)}"]`)
    if (found) return found
    const input = Object.assign(document.createElement('input'), { type: 'hidden', name: n })
    box.after(input)
    added.push(input)
    return input
  }
  const posted = name && form ? { value: hiddenInput(name), format: hiddenInput(`${name}-format`) } : undefined
  const formatBefore = posted?.format.value
  if (posted) posted.format.value = format
  const serialized = (v: string | object) => (typeof v === 'string' ? v : JSON.stringify(v))

  const stop = editor(box, {
    ...rest,
    label: label ?? textarea.getAttribute('aria-label') ?? undefined,
    ...(untouched ? { value: rich, caret: caret ?? undefined } : { text: { value: typed, caret: caret ?? undefined } }),
    onSend: (v) => {
      // a form that isn't valid yet (another field required): it says so, and nothing is sent or cleared
      if (posted && form && !form.reportValidity()) return false
      if (onSend?.(v) === false) return false
      if (posted && form) {
        posted.value.value = serialized(v)
        form.requestSubmit()
      }
    },
  })
  const ed = editorOf(box) as Editor // just made by editor() above
  let first = true
  const watch = effect(() => {
    const v = ed.value.get()
    if (posted) posted.value.value = serialized(v)
    if (first) return void (first = false)
    onChange?.(v)
  })
  const unready = ready?.(ed)
  if (focused) ed.focus()

  return () => {
    unready?.()
    watch()
    stop()
    for (const input of added) input.remove()
    if (posted && formatBefore !== undefined && !added.includes(posted.format)) posted.format.value = formatBefore
    textarea.id = box.id
    box.replaceWith(textarea)
  }
}
