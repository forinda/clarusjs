/**
 * ProseMirror, re-exported (#1139): the same copies the editor runs on, for extensions (plugins, decorations, node
 * views, input rules, keymaps, list commands). Import from here rather than installing prosemirror-* yourself: a second copy at
 * another version breaks ProseMirror's identity checks in ways that are hard to trace.
 *
 * ```ts
 * import { Plugin, PluginKey, Decoration, DecorationSet } from '@clarusjs/editor/pm'
 * ```
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export * from 'prosemirror-model'
export * from 'prosemirror-state'
export * from 'prosemirror-view'
export * from 'prosemirror-transform'
export * from 'prosemirror-commands'
export * from 'prosemirror-inputrules'
export * from 'prosemirror-keymap'
export * from 'prosemirror-history'
export * from 'prosemirror-schema-list'
