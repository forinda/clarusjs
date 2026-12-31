// What a behaviour runs on (#2074 P3): the element the editor behaviour runs on (looked up in the registry), or an
// editor itself, made by createEditorCore() or createEditor(), for an app without clarusjs.
import type { EditorCore } from '../core/core.ts'
import { followers } from '../core/follow.ts'
import { editorOf } from '../core/registry.ts'

/**
 * The editor a behaviour runs on: the element the `editor` behaviour runs on, or the editor itself (from
 * `createEditorCore()` or `createEditor()`).
 * @see https://clarusjs.com/guide/editor-composer#behaviours
 */
export type EditorTarget = Element | Omit<EditorCore, 'use'>

/** The editor `target` names; throws, naming the behaviour, when an element has none. */
export function editorFor<E extends Omit<EditorCore, 'use'>>(target: Element | E, behaviour: string): E {
  const ed = (target as Element).nodeType === 1 ? editorOf(target as Element) : target
  if (!ed) throw new Error(`@clarusjs/editor: ${behaviour}() needs an editor, or the element the editor behaviour runs on`)
  return ed as E
}

/**
 * Calls `update` now and after each change of `editor`; returns how to stop. On an editor with clarusjs signals it's
 * an effect, so the signals `update` reads (an app's, in a callback) wake it too.
 */
export function follow(editor: object, update: () => void): () => void {
  const effect = followers.get(editor)
  if (effect) return effect(update)
  update()
  return (editor as Omit<EditorCore, 'use'>).subscribe(update)
}
