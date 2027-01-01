---
title: "Rich text editor"
group: "Interactivity"
order: 12
description: "@clarusjs/editor: parts to put together (a field, a toolbar, suggestions for @ / and :, a count, Send), behaviours of your own with [use], and the server side."
---

# Rich text editor

<p class="td-lead"><code>@clarusjs/editor</code> is a rich text editor made for clarusjs: an island whose value is a signal you bind with <code>[(value)]</code>, checked and rendered on the server, built on ProseMirror. It comes in layers: parts you put together, the behaviours they're made from, and the core under both.</p>

<composer-demo />

Three kinds of product need rich text: a **composer** (chat and comments), a **rich field** (a CMS body, a form field) and a **document editor**. The parts make a composer today (below); the others will be built from the same core. If plain text, or Markdown typed into a `<textarea>`, is enough, use that: it costs nothing.

```sh
pnpm add @clarusjs/editor
```

## Parts

The editor comes as small parts you put together, each its own island. Use them as they are, or read them and build your own from the [behaviours](#behaviours) they're made of.

```tscl
@import editorField from '@clarusjs/editor/components/field.tscl'
@import editorToolbar from '@clarusjs/editor/components/toolbar.tscl'
@import editorTool from '@clarusjs/editor/components/tool.tscl'
@import editorSuggestions from '@clarusjs/editor/components/suggestions.tscl'
@import editorSend from '@clarusjs/editor/components/send.tscl'

<editor-field attach="interaction" [id]="'msg'" [label]="'Reply'" [maxLength]="2000" [(value)]="draft"
  (send)="post($event.value)" (files)="upload($event.files)" />
<editor-toolbar [field]="'msg'">
  <editor-tool command="bold" label="Bold">B</editor-tool>
</editor-toolbar>
<editor-suggestions [field]="'msg'" char="@" (search)="$event.respond(people($event.query, $event.signal))" />
<editor-send [field]="'msg'" />
```

- **`<editor-field>`** is the editor. Enter sends: `(send)` gets the value, then it clears (a send cancelled with `$info.cancel()` keeps the text). **Shift+Enter** is a new line. In a code block Enter is a new line and **Ctrl/⌘+Enter** sends; with `[enterSends]="false"` Enter is always a new line. Markdown as you type: `**bold**`, `*italic*`, `` `code` ``, three backticks for a code block. Files pasted or dropped go to `(files)` as `File`s, never into the text. `[codeBlocks]` and `[mentions]` turn those off.
- The other parts name the field with **`field="its id"`**, like `<label for>`, and wire up when its editor runs, whether they load before it or after: **`<editor-toolbar>`** with **`<editor-tool command="bold">`** (`italic`, `code`, `link`, `codeBlock`, `undo`, `redo`), **`<editor-suggestions>`** for `@`, `/` and `:`, **`<editor-count>`**, **`<editor-send>`**, and **`<editor-files>`** (a file picker for `(files)`). For an icon of your own, put it inside: `<editor-files icon="">` drops the 📎, and `<editor-send iconOnly>` drops the text. Either way, `label` still names the button.
- The parts are headless: `@clarusjs/ui` styles them by `data-part`, and a class on a part's tag lands on its top-level element (on the field, its box). Their [page on ui.clarusjs.com](https://ui.clarusjs.com/components/editor) has the API; the [chat composer](https://ui.clarusjs.com/blocks/chat-composer) and [comment box](https://ui.clarusjs.com/blocks/comment-box) there are whole examples to copy.

### Styling without @clarusjs/ui

The parts work without `@clarusjs/ui`, but a few things only show through CSS:
- **The placeholder:** attributes on the editable, not text in it.
- **The suggestion list:** it needs a background.
- **The active option:** it needs a mark.

These are the hooks the parts and behaviours set:

| Hook | On |
|---|---|
| `data-part="editor"` | the field's box: the textarea, then the editor's `div` (its editable is `[role="textbox"]` inside) |
| `[data-empty]`, `[data-placeholder]` | the editable while the document is empty; the placeholder text is in `data-placeholder` |
| `data-part="toolbar"`, `"tool"` | the toolbar and its buttons (`aria-pressed`, `disabled`) |
| `data-part="suggestions"`, `"suggestion"` | the list (`role="listbox"`) and each option (`aria-selected="true"` on the active one) |
| `data-part="suggestion-status"` | the visually hidden count for screen readers |
| `[data-mention]` | a mention in the text |
| `data-part="count"`, `[data-over]` | the length, `data-over` past the limit |
| `data-part="send"`, `[data-state]` | Send, `idle` or `busy` |
| `data-part="attach"`, `"files"` | the files button and its hidden input |

This is enough for a usable field:

```css
[data-part='editor'] { position: relative; border: 1px solid #ccc; border-radius: 6px; padding: 8px 12px; }
[data-part='editor'] > [role='textbox'] { outline: none; white-space: pre-wrap; }
[data-part='editor'] > [role='textbox'] p { margin: 0; }
[data-part='editor'] > [role='textbox'][data-empty]::before {
  content: attr(data-placeholder); position: absolute; color: #888; pointer-events: none;
}
[data-part='suggestions'] {
  margin: 0; padding: 4px; list-style: none; background: #fff; border: 1px solid #ccc; border-radius: 6px;
}
[data-part='suggestion'] { padding: 4px 8px; border-radius: 4px; cursor: pointer; }
[data-part='suggestion'][aria-selected='true'] { background: #e8eefc; }
[data-mention] { color: #2457c5; }
[data-part='count'][data-over] { color: #b42318; }
```

`position()` places the list itself, so it needs no CSS of yours.

## Loading

From the server `<editor-field>` is a plain `<textarea>`: people can type, and with `[name]` inside a form, post, all with no JavaScript. With `attach="interaction"` its code loads the first time someone focuses it, and the editor takes over with what they typed and where the caret was: nothing is lost. The other parts load no editor code of their own; ProseMirror (most of the editor's 88 KB gzip, a whole chat composer's worth) loads with the field, when someone uses it.

With JavaScript, a send that isn't cancelled also posts the form, when the field has a `[name]` and is inside one, so a form handler works either way. The field posts `<name>-format` beside the value: `text` from the bare textarea, `json` or `html` from the editor; pass it to `validate()`.

The textarea's text comes from `plainText(value, format)`, from `@clarusjs/editor/plain-text`, which loads no editor code and runs on the server: paragraphs apart by a blank line, a hard break as a line break, a mention as `@label`. It takes every format a field posts: `'json'`, `'html'`, and `'text'`, which comes back as it was typed, with its line endings as `\n` (a form sends `\r\n`) and nothing trimmed. Use it for a preview or a notification's text too, straight from a post. A value it can't read, or a format it doesn't know, gives `''`, never an error.

```ts
import { plainText, type Format } from '@clarusjs/editor/plain-text'

plainText('<p>Hi</p><p>there</p>', 'html') // 'Hi\n\nthere'
const preview = plainText(form.get('message'), form.get('message-format') as Format)
```

### Your own field

`<editor-field>` runs the composer's extensions. An island's props can't carry functions, so a field with extensions of your own (lists, a strikethrough, `#channel` chips) runs the field's behaviour, **`editorField()`**, in an island of yours. It does what `<editor-field>` does: the server renders a plain `<textarea>`, the editor takes over with the text and caret, and in a form the field posts the value and its format. The other parts find it by the textarea's id, as with `<editor-field>`.

```tscl
<script lang="ts">
  import { editorField } from '@clarusjs/editor'
  import { slackKit } from '../editor-kits.ts' // your extensions: [...composerExtensions(), strike, bulletList]
  import { post } from '../chat.ts'
  @input draft: string = ''
</script>

<form method="post">
  <textarea id="msg" name="msg" data-part="editor" aria-label="Message" rows="3"
    [use]="(t) => editorField(t, { extensions: slackKit(), format: 'json', onSend: (v) => post(v) })">{{ draft }}</textarea>
  <input type="hidden" name="msg-format" value="text" />
</form>
```

- **Options:** the editor's own (`extensions`, `format`, `maxLength`, `enterSends`, `canSend`, `onFiles`…). Also:
  - `value`: the rich value the textarea shows as text, used when nothing was typed before the editor took over;
  - `onSend`: return `false` to keep the text;
  - `onChange`: called after every change;
  - `ready(editor)`: called with the running editor; what it returns runs when the field stops.
- **Posting:** with a `name` inside a form, a send checks the form's validity, calls `onSend`, posts the form, then clears. The `<name>-format` input holds `text` from the bare textarea and the editor's format once it runs. If the page has none, the field adds one.
- **On the server:** import the same kit there, `validate(body, slackKit(), { format })`, so the server checks against the schema the browser ran.

## Format

The value is ProseMirror JSON by default, or HTML with `[format]="'html'"`: chosen when you create it, received and emitted that way, and what you store.

## Mentions

`@` asks `(search)` for people: answer with `$event.respond(items)` (or a promise of them), each `{ id, label }`. A newer query aborts the older one (`$event.signal`), and answers are cached by query. A mention is stored as a node with its `id` and `label`, and renders as `<span data-mention="id">@label</span>`. Whether that id exists is yours to check on the server.

## Suggestions

The lists after `@`, `/` and `:` work like a combobox: the editor keeps focus, ↑ and ↓ move, Enter or Tab picks, Escape closes, and a screen reader hears how many results came.

- **`/`** lists `[commands]` (`{ id, label, keywords? }`); choosing one removes what was typed and sends `(command)` with its `id` and the `editor`, to change the text (`$event.editor.run('bold')`).
- **`:`** suggests emoji (after two characters): GitHub's shortcodes first (`:+1:`, `:tada:`), then words of the name (`:thumbs_up`) and tags (`:happy`). The list (Unicode's emoji, grouped as Unicode groups them) loads the first time someone types `:`.

To build your own `:` list on the [`suggestion`](#behaviours) behaviour, use the part's helpers, from `@clarusjs/editor` (or `@clarusjs/editor/suggestion`):

- **`searchEmoji(query, limit = 8)`** resolves to the emoji for what's typed after `:`, best first: a shortcode that is the query (`+1`), one that starts with it, a word of the name (underscores for spaces), then a tag. Each is `{ id, label, char, name, group, subgroup, aliases, tags }`, so it can go straight to `search`.
- **`loadEmoji()`** resolves to the whole list, loaded as its own chunk on the first call, for a picker of your own.

```ts
search: (q) => searchEmoji(q),
pick: (item, range, e) => e.view.dispatch(e.view.state.tr.insertText(item.char, range.from, range.to)),
```

## Limits

`[maxLength]` shows a count and disables Send past it. Send is disabled while the field is blank too, or whenever `send()` wouldn't send (the editor's `sendable`). While a reply streams, `[busy]="streaming"` turns it into Stop: the same button, so focus stays on it, and it emits `(stop)`, as does Esc in the field. Length is counted in graphemes, as people count: a family emoji is one, and a mention counts as its label. The server counts the same way.

## On the server

Whatever the browser sends, check it with the same extensions before you store it. `validate()` parses the value (JSON, or HTML with ProseMirror's own parser over a small DOM), keeps only what the schema allows, refuses any URL that isn't safe, and checks the length:

```ts
import { composerExtensions } from '@clarusjs/editor'
import { renderHTML, validate } from '@clarusjs/editor/server'

const result = validate(form.get('message'), composerExtensions(), { format: form.get('message-format'), maxLength: 2000 })
if (!result.ok) return new Response(result.error, { status: 422 })
await db.messages.insert({ body: result.doc })

// A page showing messages ships no editor: their HTML, escaped, with safe links.
const html = renderHTML(message.body, composerExtensions())
```

`@clarusjs/editor/server` imports no view code. `composerExtensions()` with the same options gives the same list, so its schema is built once.

## The core

```ts
import { createEditor, composerExtensions } from '@clarusjs/editor'

const editor = createEditor({ element, extensions: composerExtensions(), format: 'json', onSend: post })
effect(() => console.log(editor.length.get()))
editor.run('bold')
```

`createEditor()` returns:

- **`value`**: a signal of the document in the chosen format. Set it to replace the document.
- **`length`**: a signal of the length in graphemes, a mention counting as its label. **`maxLength`** is the limit, if any, and **`over`** is a signal of whether the length is past it.
- **`state`**: a signal of the ProseMirror state after every change, the selection's included. Read it for a toolbar of your own.
- **`run(name, ...args)`** and **`can(name, ...args)`**: run a command by name (`bold`, `link`, `undo`, an extension's), or ask whether it can run.
- **`active(name)`**: whether a mark or block is active at the selection.
- **`addPlugin(spec)`**: adds a ProseMirror plugin ahead of the editor's own, and returns a function that removes it. See [Extending the editor](#extending-the-editor).
- **`send()`**, **`clear()`**, **`focus()`** and **`destroy()`**.
- **`view`** and **`schema`**: the ProseMirror view and schema, for what the rest doesn't cover.

`editable` is a signal too. `editor.editable.set(false)` makes the field read-only (`contenteditable="false"` and `aria-readonly`), for instance while an AI rewrite streams in until it's accepted. Commands don't run, toolbar buttons disable and suggestion lists close. Transactions the app dispatches itself still apply. `editable.set(true)` turns editing back on.

`canSend` decides whether Enter, Ctrl/⌘+Enter and `send()` send. It gets `{ doc, blank, over, editor }`, and by default it allows a document that isn't blank and is within the limit. A composer with attachments can send them with no text:

```ts
const editor = createEditor({ element, extensions: composerExtensions(), format: 'json', onSend: post,
  canSend: ({ blank, over }) => !over && (!blank || files.length > 0) })
```

Without `onSend` the editor has no send, as for a document rather than a composer: Enter is a new line, Ctrl/⌘+Enter is left to an extension or a plugin to bind, and `send()` returns `false`. `value` is already the new document when a plugin view's `update()` runs.

### Commands

Besides `run(name, ...args)`, the editor has its extensions' commands as functions, typed by the extensions you give it (`@clarusjs/editor` 0.6.3 or later):

```ts
const editor = createEditor({ element, extensions: [base, bold, italic, link, history], format: 'html' })

editor.commands.bold()                          // true when it ran
editor.commands.link('https://clarusjs.com')    // typed: link takes an href
editor.chain().focus().bold().italic().run()    // one transaction, one undo step
editor.can().link(href)                         // could it run now? Nothing changes
editor.can().chain().bold().link(href).run()    // could the whole chain run?
```

- **`commands`** has one function per command of the extensions given. Each returns `true` when the command ran, as `run()` does.
- **`chain()`** collects commands and runs them with `run()`, as one transaction: one change, one undo step. If any of them can't run, none do and `run()` returns `false`. `focus()` in a chain focuses the editor once it has run.
- **`can()`** with no arguments asks each command, or a chain, whether it could run, without changing anything: for a toolbar button's `disabled`. `can(name, ...args)` still answers by name.
- **`isActive()`** is `active()` under the name other editors use (`isActive('heading', 2)`). **`getAttributes(name)`** gives the attributes of a mark at the selection (`getAttributes('link').href`) or of the nearest node of that type around it, and `{}` when there's none.

The types come from the list itself. An extension made with `defineExtension()` carries its commands' names and arguments, so `editor.commands.nope()` and `editor.commands.link()` (no href) are type errors. `composerExtensions()` and `richTextExtensions()` stay plain `Extension[]`, so you can add to them, and an editor made from them accepts any command name, as `run()` does.

### Without clarusjs

`createEditorCore()`, from `@clarusjs/editor/core` (`@clarusjs/editor` 0.6.2 or later), is the same editor with no clarusjs signals, so it runs with another framework or none. It takes the same options. It gives the same commands, `send()`, `view` and `schema`, and its state comes in two forms:

- **`get()`**: a snapshot, `{ value, length, over, editable, sendable, state }`. It's the same object until the editor changes, so a framework can compare it by identity (React's `useSyncExternalStore(editor.subscribe, editor.get)`).
- **`subscribe(listener)`**: calls `listener` after every change, and returns a function that stops it.

It also has **`setValue(value)`** (replaces the document, with no undo step) and **`setEditable(on)`**.

Its events come through **`on(event, listener)`**, which returns a function that stops listening, and **`off(event, listener)`**:

| Event | When | Given |
|---|---|---|
| `transaction` | every transaction, once the view shows it | `{ transaction, state, prev, docChanged }` |
| `update` | the document changed | `{ value }` |
| `selectionUpdate` | only the selection changed | `{ state }` |
| `focus`, `blur` | the field gained or lost focus | `{ event }` |
| `send` | a send went through, before the editor clears | `{ value }` |
| `files` | files were pasted or dropped, and `onFiles` took them | `{ files }` |
| `destroy` | the editor is going; the last event | `{}` |

```js
import { createEditorCore } from '@clarusjs/editor/core'
import { composerExtensions } from '@clarusjs/editor/extensions'

const editor = createEditorCore({ element, extensions: composerExtensions(), format: 'json', onSend: post })
editor.on('update', ({ value }) => save(value))
editor.subscribe(() => (button.disabled = !editor.get().sendable))
```

A page that imports only the core bundles nothing reactive from clarusjs: only the attribute checks the schema uses. `createEditor()` is this editor with its signals added, so it has `get()`, `subscribe()` and `on()` too. A plugin gets the editor it was added to, so a plugin for the core (`definePlugin<EditorCore>({…})`) reads `get()`, not signals.

The `toolbar`, `bubble` and `suggestion` [behaviours](#behaviours) take this editor itself as `editor`, as well as the element the `editor` behaviour runs on (`@clarusjs/editor` 0.6.3 or later). They still own the keyboard and ARIA (one tab stop, `aria-pressed`, the combobox's `aria-activedescendant`), and your markup stays yours. A page using them bundles nothing reactive from clarusjs either.

```js
import { createEditorCore } from '@clarusjs/editor/core'
import { composerExtensions } from '@clarusjs/editor/extensions'
import { toolbar } from '@clarusjs/editor/toolbar'
import { suggestion } from '@clarusjs/editor/suggestion'

const editor = createEditorCore({ element, extensions: composerExtensions(), format: 'json' })
const stops = [
  toolbar(bar, { editor }),   // <div aria-label="Formatting"><button data-command="bold">…</div>
  suggestion(list, { editor, char: '@', search: findPeople, pick: (item, range, e) => e.run('mention', item, range) }),
]
// later: stops.forEach((stop) => stop()); editor.destroy()
```

`pick` gets the editor given: the core editor here, an `Editor` when `editor` is an element.

A whole composer on a plain page, built by Vite with no clarusjs plugin, is in the repository: [`examples/editor-vanilla`](https://github.com/forinda/clarusjs/tree/main/examples/editor-vanilla). It has a toolbar, @-mentions, a count and a send button, and its browser test types, formats, mentions and sends there.

## Extensions

An extension is a plain object: the nodes and marks it adds, its commands by name, keys, input rules and ProseMirror plugins, and the extensions it `requires` or `conflicts` with. Its `active` states answer `editor.active(name, ...args)`, which also sets a toolbar button's `aria-pressed`: `active: () => ({ heading: (state, level) => … })` answers `active('heading', 2)`. Without one, `active()` checks for a mark at the selection, or a node anywhere around it, by its type's name or a command-style name (`bulletList` is true inside a list item). An object argument checks that node's attributes: `active('heading', { level: 2 })`. A node's or mark's `render` describes its HTML without a DOM, so the server renders with the same specs.

```ts
import { defineExtension } from '@clarusjs/editor'

const highlight = defineExtension({
  name: 'highlight',
  marks: { highlight: { parseDOM: [{ tag: 'mark' }], render: () => ['mark', 0] } },
})
```

### Blocks

A document editor needs more blocks than a composer. Each block below is an extension of its own, in no default list; `richTextExtensions()` lists them all, with the composer's marks and link, code blocks, Markdown shortcuts and history. Pass the same list to `validate()` and `renderHTML()` on the server.

| Extension | HTML | Commands | Keys | As you type |
|---|---|---|---|---|
| `heading({ levels })` (1 to 3 by default) | `<h1>`…`<h6>` | `heading(level)`, `paragraph()` | Ctrl/⌘+Alt+level | `## ` |
| `bulletList` (with `listItem`) | `<ul><li>` | `bulletList` | Ctrl/⌘+Shift+8 | `- ` |
| `orderedList` (with `listItem`) | `<ol start>` | `orderedList` | Ctrl/⌘+Shift+7 | `1. ` |
| `taskList` | `<ul data-type="task-list"><li data-checked>` | `taskList`, `toggleTask` | | `[ ] `, `[x] ` |
| `blockquote` | `<blockquote>` | `blockquote` (in or out) | Ctrl/⌘+Shift+. | `> ` |
| `strike` | `<s>` | `strike` | Ctrl/⌘+Shift+X | `~~text~~` |
| `horizontalRule` | `<hr>` | `horizontalRule` | | `---` |
| `image` | `<img src alt>` | `image({ src, alt })` | | |

- **In a list item:** Enter starts the next item, Enter on an empty item leaves the list, Tab nests the item and Shift+Tab lifts it.
- **A list command run again** takes the selection back out of the list.
- **A heading level** outside the extension's `levels` is refused, by `validate()` too.
- **An image's `src`** passes clarusjs's URL check, as a link's `href` does: a `javascript:` image is dropped when pasted, refused by the command, and refused by `validate()`.
- **Markdown shortcuts:** the `As you type` column works when `markdownShortcuts` is in the list, for whichever of these blocks the editor has.

```ts
import { editor, richTextExtensions } from '@clarusjs/editor'
import { validate } from '@clarusjs/editor/server'

editor(el, { extensions: richTextExtensions({ headingLevels: [2, 3] }), format: 'json' })
const result = validate(body, richTextExtensions({ headingLevels: [2, 3] }))
```

### Chips

`chip()` makes an inline token with attributes, as `mention` is for `@`: a `{{variable}}` in a prompt template, or a `#tag`. Each chip is an extension of its own, in no default list. A chip brings:

- its node;
- an insert command, `editor.run(name, attrs, range?)`, which is what a suggestion's pick calls, with a space after the chip;
- Backspace removing the chip whole;
- with `match`, an input rule that turns text typed in full into a chip.

```ts
import { chip } from '@clarusjs/editor'

const variable = chip({
  name: 'variable',
  attrs: { name: {} },
  render: (a) => ['span', { 'data-var': a.name }, a.name],
  text: (a) => `{{${a.name}}}`,
  match: /\{\{(?<name>\w+)\}\}$/, // typed in full; the named groups are its attributes
})
const tag = chip({ name: 'tag', attrs: { id: {}, label: {} }, text: (a) => '#' + a.label })

suggestion(list, { editor: el, char: '#', search, pick: (item, range, ed) => ed.run('tag', { id: item.id, label: item.label }, range) })
```

- **`text`** is the chip's text, for `plainText()` and `leafText`.
- **Parsing:** the parse rule comes from `render`, which has to keep each attribute in an HTML attribute; otherwise pass `parseDOM`. Without a `render`, the chip renders `<span data-chip="tag" data-id="…" data-label="…">#label</span>`.
- **On the server,** `validate()` and `renderHTML()` take a chip like any node, and so does `toMarkdown()`. The chip's Markdown is its text, or its own `markdown(attrs, out)`; escape attribute values there with `out.escape`.
- **Plain text:** pass the extensions as `plainText(value, 'json', extensions)` to get a chip's text from a JSON value.

### Markdown

`toMarkdown(value, extensions)`, from `@clarusjs/editor/markdown`, writes a document as Markdown: for a preview, an export, or a prompt sent to a model. It takes a JSON value (or its string) or a ProseMirror node, and needs no DOM, so it runs on the server too. Validate a posted value first and pass the checked document.

```ts
import { toMarkdown } from '@clarusjs/editor/markdown'

const result = validate(body, richTextExtensions(), { format: 'json' })
if (result.ok) await model.send(toMarkdown(result.doc, richTextExtensions()))
```

- **Built-in nodes and marks** write CommonMark. Strikethrough (`~~`) and tasks (`- [ ]`) are GitHub's. Lists are tight, and an ordered list counts from its `start`.
- **Escaping:** text is escaped where Markdown would read it as syntax: `*`, `_`, `` ` ``, `[`, `]`, `~`, and a `#`, `-`, `1.` or `>` at a line's start. Inline code gets a fence longer than any backticks inside it.
- **An extension adds its own** with `markdown` on a spec. A node's is `(node, out) => string`, where `out` gives `inline(node)`, `blocks(node, separator)`, `escape(text)` and `url(href)`. A mark's is `{ open, close }`, each a string or a function of the mark.
- **Without a `markdown`,** a node gives its text and a mark leaves its text plain.
- **Reading Markdown in** (on paste, say) isn't here.

```ts
nodes: { variable: { /* … */ markdown: (node) => `{{${node.attrs.name}}}` } },
marks: { highlight: { /* … */ markdown: { open: '==', close: '==' } } },
```
### Toggle and callout

Two blocks for a Notion-style editor. Each is an extension of its own, in no default list.

```ts
import { callout, toggle } from '@clarusjs/editor'

editor(el, { extensions: [base, toggle, callout({ emoji: '💡' }), history], format: 'json' })
editor.run('toggle')                  // wrap the selected blocks: the first is the summary
editor.run('callout', { emoji: '📌' })
```

- **`toggle`:** `<div data-toggle="open|closed">`.
  - Its open state is an attribute, so it survives `validate()` and `renderHTML()`.
  - `fold` opens or closes the toggle with the caret (Ctrl/⌘+Alt+Enter). Running `toggle` inside one lifts its blocks out.
  - In the browser, a chevron button (`data-part="toggle-button"`, with `aria-expanded`) folds it too.
  - A closed toggle shows only its first block. `@clarusjs/ui`'s CSS does this with or without JavaScript.
- **`callout({ emoji, pick })`:** `<aside data-callout="💡">`, one line of text.
  - `! ` at a line's start makes one. `callout({ emoji })` sets the emoji, and `callout()` with no emoji turns it back into a paragraph.
  - In the browser, the emoji is a labelled button (`data-part="callout-emoji"`). It calls `pick(current, set, button)`, for a picker of your own, or by default moves to the next of 💡 📌 ⚠️ ✅.

### Moving blocks

`moveBlocks()` moves the top-level block with the caret up or down. It works by command (`moveBlockUp`, `moveBlockDown`) or by key (Alt+Shift+↑/↓). Each move is one undo step, and the caret stays where it was in the block.

With `handle: true`, a button (`data-part="block-handle"`, labelled "Move block") sits beside the block under the pointer, or beside the caret's block when the button has focus.

- **Drag** the handle to move its block, through ProseMirror's own drag and drop.
- **Click** it, or press Enter on it, to call `onHandle(pos, view)`, for a block menu of your own.

```ts
import { moveBlocks } from '@clarusjs/editor'

editor(el, { extensions: [...richTextExtensions(), moveBlocks({ handle: true, onHandle: openBlockMenu })], format: 'json' })
```
### Ghost text

`ghostText({ suggest, delay })` shows an inline completion. When typing pauses (600 ms by default), with a caret and no selection, `suggest(before, signal)` gets the text before the caret. It returns the continuation, as a promise or as a stream (an async iterable of chunks).

```ts
ghostText({
  suggest: (before, signal) => fetch('/complete', { method: 'POST', body: before, signal }).then((r) => r.text()),
})
```

- **Display:** the continuation shows grey at the caret (`data-part="ghost"`) and is never in the value. A hint describes it to screen readers through `aria-describedby`.
- **Accept and dismiss:** **Tab** (or `acceptGhost`) inserts it as typed text. **Escape** (or `dismissGhost`) dismisses it, and so do typing, moving the caret and composing. A dismissal also aborts a request still running.
- **Tab priority:** a plugin added with `addPlugin`, such as an open suggestion list, sees Tab first.
### Pending changes

`propose(editor, range, source)` shows a proposed replacement for a range, such as an AI rewrite of the selection, as a word diff. It needs the `pendingChanges` extension. `source` is text, or a stream (an async iterable of chunks) that re-renders the diff as it comes.

```ts
import { pendingChanges, propose } from '@clarusjs/editor'

const change = propose(editor, editor.view.state.selection, rewrite(selectedText))
await change.done     // the stream ended
change.accept()       // or change.reject()
```

- **The diff:** what goes is `data-part="diff-delete"` and what comes is `data-part="diff-insert"`. Both are decorations, so neither is in the value.
- **While pending:** the editor is read-only but keeps focus. **Ctrl/⌘+Enter** accepts and **Escape** rejects.
- **Accept** replaces the range in one undo step.
- **Reject** leaves the text as it was and selects what was selected.
- **Range:** it should sit inside one textblock.

ProseMirror itself (`Plugin`, `PluginKey`, `Decoration`, `DecorationSet`, `NodeSelection`, `Fragment`, `toggleMark`, `InputRule`, `keymap` and the rest of `prosemirror-model`, `-state`, `-view`, `-transform`, `-commands`, `-inputrules`, `-keymap`, `-history` and `-schema-list`, whose `splitListItem`, `sinkListItem`, `liftListItem` and `wrapInList` work the built-in lists) comes from **`@clarusjs/editor/pm`**: the same copies the editor runs on, so your `package.json` needs no `prosemirror-*` entry. A `prosemirror-*` package of your own at another version is a second copy, and ProseMirror's identity checks fail between the two.

```ts
import { Plugin, Decoration, DecorationSet } from '@clarusjs/editor/pm'
```

ProseMirror's view stylesheet comes the same way, as **`@clarusjs/editor/pm.css`**. It holds the rules the view itself relies on: `white-space: pre-wrap` on the field, the selected node's outline and hiding the browser's own selection while a node is selected. It's a copy of `prosemirror-view/style/prosemirror.css` at the version the editor runs on.

```css
@import '@clarusjs/editor/pm.css';
```

### An extension, live

Here an extension adds a highlight mark: its command (for the toolbar's button), a key (**Ctrl/⌘+Shift+H**) and an input rule (two equals signs on each side of a word). The editor is mounted with [`[use]`](#behaviours), with the composer's extensions and this one, and its value, HTML here, shows below it as you type. Change the code and the editor follows; **Open in playground** takes it to the full playground.

```tscl :embed [A highlight extension]
<script>
  import { effect } from 'clarusjs/runtime'
  import { composerExtensions, defineExtension, editor, editorOf, toolbar } from '@clarusjs/editor'
  import { InputRule, toggleMark } from '@clarusjs/editor/pm'

  // An extension: a mark, the command that toggles it, a key, and an input rule (==text== as you type).
  const highlight = defineExtension({
    name: 'highlight',
    // inclusive: false, so text typed after a highlight isn't highlighted too.
    marks: { highlight: { inclusive: false, parseDOM: [{ tag: 'mark' }], render: () => ['mark', 0] } },
    commands: (schema) => ({ highlight: () => toggleMark(schema.marks.highlight) }),
    keys: (schema) => ({ 'Mod-Shift-h': toggleMark(schema.marks.highlight) }),
    inputRules: (schema) => [
      // After a space or at the start, and not around spaces: `a == b` stays as typed.
      new InputRule(/(^|\s)==([^=\s][^=]*?)==$/, (state, [, space, text], start, end) =>
        state.tr.replaceWith(start + space.length, end, schema.text(text, [schema.marks.highlight.create()])),
      ),
    ],
  })

  let field
  let html = state('')
  // Mounted with [use]: the editor, with the composer's extensions and this one.
  const mount = (el) => {
    field = el
    const dispose = editor(el, {
      extensions: [...composerExtensions(), highlight],
      format: 'html',
      label: 'Notes',
      value: '<p>Select some text and press <mark>Highlight</mark> (Ctrl+Shift+H), or type two equals signs on each side of a word.</p>',
    })
    const stop = effect(() => (html = String(editorOf(el).value.get())))
    return () => (stop(), dispose())
  }
</script>

<div class="notes">
  <div class="box" [use]="mount"></div>
  <!-- After the editor: toolbar() wires to the element the editor runs on. -->
  <div role="toolbar" aria-label="Formatting" [use]="(el) => toolbar(el, { editor: field })">
    <button type="button" data-command="bold" aria-label="Bold"><b>B</b></button>
    <button type="button" data-command="highlight">Highlight</button>
  </div>
  <pre>{{ html }}</pre>
</div>

<!-- global: the editor's text is ProseMirror's, not this template's, so scoped rules wouldn't reach it. -->
<style global>
  .notes { display: grid; gap: 8px; max-width: 520px; }
  .notes .box { border: 1px solid #8884; border-radius: 6px; padding: 8px 10px; min-height: 4lh; }
  .notes .box:has(:focus-visible) { outline: 2px solid #4f7cff; }
  .notes .box :focus-visible { outline: none; }
  .notes [aria-pressed='true'] { background: #4f7cff33; }
  .notes mark { background: #fde68a; color: #1c1917; }
  .notes pre { white-space: pre-wrap; font-size: 12px; opacity: 0.8; }
</style>
```

The built-in ones: `base` (paragraphs, text, hard breaks), `bold`, `italic`, `code`, `link` (URL-checked), `codeBlock`, `mention`, `markdownShortcuts`, `history`, `placeholder(text)`, and `composerExtensions()`, the composer's list.

`buildSchema(extensions)` gives the ProseMirror schema for a list: their nodes in order (the first is the top node, unless one is `doc`) and marks, each `render` used as `toDOM`. It throws, naming them, when an extension `requires` one that's missing, `conflicts` with one that's there, or defines a node or mark another one defines too. The editor and `validate()` build theirs with it; call it yourself for ProseMirror code of your own (`buildSchema(composerExtensions())`).

### Options, reuse and order

An extension is a plain object, so options, reuse, order and state need no API of their own. Each pattern is ordinary JavaScript:

**Options** come through a function that makes the extension, as `heading({ levels })` and `placeholder(text)` do:

```ts
import { defineExtension } from '@clarusjs/editor'
import { toggleMark } from '@clarusjs/editor/pm'

function highlight(options: { tag?: 'mark' | 'span' } = {}) {
  const tag = options.tag ?? 'mark'
  return defineExtension({
    name: 'highlight',
    marks: { highlight: { parseDOM: [{ tag }], render: () => [tag, { class: 'highlight' }, 0] } },
    commands: (schema) => ({ highlight: () => toggleMark(schema.marks.highlight) }),
  })
}
```

**Reuse** an extension by spreading it and replacing a part. A replaced function can call the original, so this bold keeps its own **Ctrl/⌘+B** and adds **Ctrl/⌘+Shift+B**. Its commands keep their types:

```ts
import { bold, defineExtension } from '@clarusjs/editor'
import { toggleMark } from '@clarusjs/editor/pm'

const boldPlus = defineExtension({
  ...bold,
  name: 'boldPlus',
  keys: (schema) => ({ ...bold.keys!(schema), 'Mod-Shift-b': toggleMark(schema.marks.strong) }),
})
```

**Order** is the list's. An extension listed earlier gets a key first (see [the order of keys](#extending-the-editor)). When two extensions give a command the same name, the one listed later is used. To put your own extension ahead of a bundle's, list it first: `[mine, ...composerExtensions()]`.

**Lifecycle** goes through the extension's `use`: a [plugin](#plugins) is told when the editor mounts (what `mount` returns runs when the editor goes), when the document or selection changes, and when the field gains or loses focus.

**State for each editor** is kept by the editor it belongs to. The same extension list can serve several editors, and the server, so a value in the function that makes the extension would be shared by all of them. Keep it in a `WeakMap` instead:

```ts
import { composerExtensions, createEditor, defineExtension, definePlugin, type Editor } from '@clarusjs/editor'

function wordCount() {
  const counts = new WeakMap<Editor, number>()
  const count = (editor: Editor) => counts.set(editor, editor.view.state.doc.textBetween(0, editor.view.state.doc.content.size, ' ', ' ').split(/\s+/).filter(Boolean).length)
  const extension = defineExtension({
    name: 'wordCount',
    use: [definePlugin({
      mount: (editor) => { count(editor); return () => counts.delete(editor) },
      change: (editor, { doc }) => { if (doc) count(editor) },
    })],
  })
  return { extension, words: (editor: Editor) => counts.get(editor) ?? 0 }
}

const { extension, words } = wordCount()
const editor = createEditor({ element, extensions: [...composerExtensions(), extension], format: 'json' })
words(editor) // 0 until typed in
```

These run as written in the editor's tests (`packages/editor/test/extension-patterns.test.ts`).

## Extending the editor

Everything below imports ProseMirror from `@clarusjs/editor/pm`.

**Order.** A key goes to the first handler that takes it. The order is:

1. Plugins added with `addPlugin()`, the latest first.
2. Plugins added with `use()` (and extensions' `use`), in the order added: the extensions', then the app's.
3. The editor's input-method guard: in Safari, the Enter that confirms a word goes no further.
4. Each extension's `keys`, in the order the extensions are listed.
5. The editor's Enter: send, or a new line.
6. Input rules.
7. ProseMirror's base keys (Backspace, Delete, arrows across nodes).
8. Each extension's `plugins`, then its `nodeViews`.
9. Plugins added with `use()` and `priority: 'after-editor'`, in the order added.

To take a key before the editor's Enter, bind it in an extension's `keys` or add a plugin with `addPlugin()`.

**Decorations** style or mark up a range without changing the document: search hits, a diff, ghost text. An extension's `plugins` gives the editor a plugin with a `decorations` prop:

```ts
import { defineExtension } from '@clarusjs/editor'
import { Decoration, DecorationSet, Plugin } from '@clarusjs/editor/pm'

const todos = defineExtension({
  name: 'todos',
  plugins: () => [new Plugin({
    props: {
      decorations(state) {
        const found: Decoration[] = []
        state.doc.descendants((node, pos) => {
          if (!node.isText) return
          for (const m of node.text!.matchAll(/TODO/g)) found.push(Decoration.inline(pos + m.index, pos + m.index + 4, { class: 'todo' }))
        })
        return DecorationSet.create(state.doc, found)
      },
    },
  })],
})
```

**Node views** draw a node with DOM of your own in the browser, such as a checkbox the person can tick. `nodeViews` maps node names to ProseMirror node view constructors. The server still renders the node's `render`.

```ts
import type { NodeViewConstructor } from '@clarusjs/editor/pm'

const checkbox: NodeViewConstructor = (node, view, getPos) => {
  const dom = document.createElement('input')
  dom.type = 'checkbox'
  dom.checked = node.attrs.checked
  dom.addEventListener('change', () => view.dispatch(view.state.tr.setNodeAttribute(getPos()!, 'checked', dom.checked)))
  return { dom }
}
const tasks = defineExtension({
  name: 'tasks',
  nodes: { check: { group: 'inline', inline: true, atom: true, attrs: { checked: { default: false } },
    parseDOM: [{ tag: 'input[type=checkbox]', getAttrs: (d) => ({ checked: (d as HTMLInputElement).hasAttribute('checked') }) }],
    render: (n) => ['input', { type: 'checkbox', ...(n.attrs.checked ? { checked: '' } : {}) }] } },
  nodeViews: () => ({ check: checkbox }),
})
```

**A key for a while**, such as Enter picking from a menu of your own while it's open: `addPlugin()` puts it ahead of everything else. The function it returns takes the key away again.

```ts
const remove = editor.addPlugin({ props: { handleKeyDown: (view, event) => event.key === 'Enter' && (pick(), true) } })
// once the menu closes
remove()
```

**A toolbar of your own** reads `editor.state` in an effect, so it updates on every change, the selection's included:

```ts
effect(() => {
  editor.state.get()
  boldButton.setAttribute('aria-pressed', String(editor.active('bold')))
  boldButton.disabled = !editor.can('bold')
})
```

These snippets run as written in the editor's tests (`packages/editor/test/extending.test.ts`).

### Plugins

`definePlugin()` takes the editor's events by name, and `editor.use()` adds it, returning a function that removes it. Each handler gets the `Editor`, so it can `run()` a command or read `state` without ProseMirror's view. An extension takes the same objects in its `use` list.

```ts
import { definePlugin } from '@clarusjs/editor'

const off = editor.use(definePlugin({
  keys: { 'Mod-k': () => (openLinkField(), true) },
}))
```

- **`keys`**: bindings by [keymap name](https://prosemirror.net/docs/ref/#keymap) (`Mod-k` is ⌘K on a Mac, Ctrl+K elsewhere). Returning true takes the key. None runs while an input method is composing a word, the same guard as an extension's `keys`.
  ```ts
  keys: { Enter: (ed) => ed.length.get() === 0 && files.length > 0 && (sendFiles(), true) }
  ```
- **`change`**: called after each transaction that changed something, saying whether the document, the selection or the stored marks changed, with the new and previous state.
  ```ts
  change: (ed, { doc, selection }) => { if (selection && !doc) placeBubble(ed.view.state.selection) }
  ```
- **`focus`** and **`blur`**, with the event:
  ```ts
  blur: () => closeMenus()
  ```
- **`paste`** and **`drop`**: the text, HTML and files, and for a drop its position. Returning true takes it. With `onFiles` set on the editor, pasted and dropped files go there first.
  ```ts
  paste: (ed, { files }) => files.length > 0 && (attach(files), true)
  ```
- **`click`**: the position and the node there. Returning true takes the click.
  ```ts
  click: (ed, { node }) => node?.type.name === 'image' && (openViewer(node.attrs.src), true)
  ```
- **`hover`**: the top-level block under the pointer, each time it changes, and `null` once the pointer leaves. Use it to place a drag handle.
  ```ts
  hover: (ed, { block }) => block ? handle.show(block.dom) : handle.hide()
  ```
- **`decorations`**: a `DecorationSet` for the state, as a plugin's `decorations` prop.
  ```ts
  decorations: (state) => DecorationSet.create(state.doc, hits(state.doc))
  ```
- **`mount`**: called once the plugin is in. The function it returns runs when the plugin is removed or the editor is destroyed.
  ```ts
  mount: (ed) => { const id = setInterval(() => save(ed.value.get()), 5000); return () => clearInterval(id) }
  ```
- **`priority`**: `'before-editor'` (the default) puts the plugin ahead of the editor's own keys and Enter; `'after-editor'` puts it after them, for a key only when nothing else takes it. Plugins of one priority run in the order they were added.
- **`plugin`**: a raw ProseMirror `PluginSpec`, added beside the rest, for what the hooks don't cover.

These run in the editor's tests (`packages/editor/test/use-plugin.test.ts`).

## Behaviours

The parts are made of behaviours, each `(element, options) → dispose` for `[use]`, so you can build your own:

- **`editor`** makes an editor inside the element; `editorOf(element)` finds it again.
- **`toolbar`** wires buttons named by `data-command` (`bold`, `italic`, `code`, `link`, `codeBlock`) to it, with `aria-pressed`, `disabled` and one tab stop. A command's arguments go in `data-args` as JSON (`data-command="heading" data-args="[2]"`): `run`, `can` and `active` all get them. A button whose `data-args` isn't JSON stays disabled. The link button, and Ctrl/⌘+K, calls `onLink(request)` for your own address field: `toolbar(el, { editor, onLink: (r) => openPopover(r.button, r.href, r.apply, r.remove, r.cancel) })`. The request carries the link at the caret (`href`, and `from` and `to` for the whole link) or the selection. It keeps that range while your field has focus: `apply(href)`, `remove()` and `cancel()` select it again, act, and give the editor back its focus. `editor.select(from, to)` does the same for UI of your own. Without `onLink`, the browser's prompt asks. With `overflow: { label: 'More' }` (on the part, `overflow="More"`), the buttons past the toolbar's width hide, last first, into a More menu (`data-part="tool-more"` and `"tool-menu"`, `role="menu"`). The menu runs the same commands and shows the same pressed and disabled state. Roving focus skips the hidden buttons, ↓ on More opens the menu, and Escape closes it.
- **`bubble`** floats an element above the selection (below when there's no room), for formatting on selection: `bubble(el, { editor, show })`, or the `<editor-bubble field>` part around a toolbar. `show(state)` decides when it shows; by default that's whenever the selection isn't empty.
  - It shows only while the editor, or the bubble, has focus, so a link field inside keeps it open.
  - Escape hides it until the selection changes, and it stays hidden while the pointer drags a selection.
  - A press on a button inside keeps the editor's selection; one on a field inside takes focus.
- **`suggestion`'s options:** an item's `hint` shows as `data-part="suggestion-hint"`. Items in a row with the same `group` come under a heading (`data-part="suggestion-group"`, `role="presentation"`), which the arrow keys pass by. `render(item, li)` fills an option your own way (an avatar, an icon, a description). The behaviour keeps the option's id, role and `aria-selected`, so the combobox stays the same.
- **`suggestion`** opens a list for a trigger character, with your `search` and `pick`.
- **`content`** shows a value as the editor shows it (a sent message, a stored comment), through the schema.
- **`onEditor(id, wire)`** wires anything to the editor of the field with that id, now or once it runs: it's how the parts find their field.

```tscl
<script>
  import { composerExtensions, editor, toolbar } from '@clarusjs/editor'
  let field
  const mount = (el) => editor((field = el), { extensions: composerExtensions(), format: 'json', label: 'Note' })
</script>

<fragment>
  <div [use]="mount"></div>
  <div aria-label="Formatting" [use]="(el) => toolbar(el, { editor: field })">
    <button type="button" data-command="bold" aria-label="Bold">B</button>
  </div>
</fragment>
```
