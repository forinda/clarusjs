<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/logo.svg" width="96" height="96" alt="clarusjs logo">
</p>

<h1 align="center">@clarusjs/editor</h1>

<p align="center"><strong>A rich text editor for clarusjs, in small pieces you put together.</strong></p>

<p align="center"><a href="https://clarusjs.com/guide/editor-composer">Guide</a> · <a href="https://ui.clarusjs.com/blocks/chat-composer">Examples</a> · <a href="https://clarusjs.com">clarusjs</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@clarusjs/editor"><img src="https://img.shields.io/npm/v/%40clarusjs%2Feditor" alt="@clarusjs/editor version on npm"></a> <a href="https://www.npmjs.com/package/@clarusjs/editor"><img src="https://img.shields.io/npm/dm/%40clarusjs%2Feditor?label=downloads%2Fmonth" alt="@clarusjs/editor monthly downloads on npm"></a> <img src="https://img.shields.io/npm/l/%40clarusjs%2Feditor" alt="License: MIT"></p>

A rich text editor for [clarusjs](https://clarusjs.com), built on ProseMirror, in small pieces you put together.

From the server it's a plain `<textarea>`: people can type, and post a form, before any JavaScript loads. The editor
takes over the first time someone focuses it, keeping what they typed.

<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/readme/editor-chat-composer.png" width="640" alt="A chat composer: a sent message with bold text, and a reply being typed with the @ mention list open">
</p>

## Install

```sh
pnpm add @clarusjs/editor
```

## A composer in five parts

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

The field is the editor. Every other part names it with `field="its id"`, the way `<label for>` names an input.

## What's in the package

### Parts

Headless `.tscl` islands. Use them as they are, or read them and build your own.

| Part | What it does |
|---|---|
| `<editor-field>` | The editor. Enter sends, Shift+Enter is a new line, Markdown shortcuts as you type. |
| `<editor-toolbar>` | A toolbar for the field, holding `<editor-tool>` buttons. |
| `<editor-tool>` | One command: `bold`, `italic`, `code`, `link`, `codeBlock`, `undo`, `redo`. |
| `<editor-suggestions>` | A suggestion list for `@` mentions, `/` commands or `:` emoji. |
| `<editor-count>` | The length against the field's `[maxLength]`, as `120/2000`; marked `data-over` past it. |
| `<editor-send>` | A send button. |
| `<editor-files>` | A file picker; the files go to the field's `(files)`. |

They're unstyled: [@clarusjs/ui](https://www.npmjs.com/package/@clarusjs/ui) styles them by their `data-part`, or
write your own CSS (the guide lists the hooks).

### Behaviours

`editor`, `toolbar`, `suggestion` and `content`: plain functions for `[use]`, to build your own parts from the same
pieces.

### The core

`createEditor()` and extensions written as plain objects.

`createEditorCore()` (`@clarusjs/editor/core`) is the same editor without clarusjs signals, for another framework or
none: a snapshot from `get()`, `subscribe()`, and events through `on()`.

### On the server

`@clarusjs/editor/server` has no DOM and no view code. Check what the browser sends with the same extensions it ran,
then render stored messages as safe HTML.

The composer above sends with JavaScript, through `(send)`. To post a form instead (it works before any script), give
the field a `[name]`: it posts the value under that name and its format under `<name>-format` (`text` with no
JavaScript). Leave out `(send)` there, so a message isn't sent twice.

```tscl
<form method="post" action="/messages">
  <editor-field [id]="'msg'" [label]="'Reply'" [name]="'message'" [maxLength]="2000" />
  <button>Send</button>
</form>
```

```ts
import { composerExtensions, type Format } from '@clarusjs/editor'
import { renderHTML, validate } from '@clarusjs/editor/server'

const message = form.get('message'), format = form.get('message-format')
if (typeof message !== 'string' || !['text', 'json', 'html'].includes(format as string)) return new Response('Bad request', { status: 400 })
const result = validate(message, composerExtensions(), { format: format as Format, maxLength: 2000 })
if (!result.ok) return new Response(result.error, { status: 422 })
await db.messages.insert({ body: result.doc })

// A page showing messages ships no editor code.
const html = renderHTML(message.body, composerExtensions())
```

## Links

- The guide: https://clarusjs.com/guide/editor-composer
- Whole examples to copy (a chat composer, a comment box): https://ui.clarusjs.com

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
