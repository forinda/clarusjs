# @clarusjs/editor

A rich text editor for [clarusjs](https://clarusjs.com), built on ProseMirror, in small pieces you put together.

From the server it's a plain `<textarea>`: people can type, and post a form, before any JavaScript loads. The editor
takes over the first time someone focuses it, keeping what they typed.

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

<editorField attach="interaction" [id]="'msg'" [label]="'Reply'" [maxLength]="2000" [(value)]="draft"
  (send)="post($event.value)" (files)="upload($event.files)" />
<editorToolbar [field]="'msg'">
  <editorTool command="bold" label="Bold">B</editorTool>
</editorToolbar>
<editorSuggestions [field]="'msg'" char="@" (search)="$event.respond(people($event.query, $event.signal))" />
<editorSend [field]="'msg'" />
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

### On the server

`@clarusjs/editor/server` has no DOM and no view code. Check what the browser sends with the same extensions it ran,
then render stored messages as safe HTML:

```ts
import { composerExtensions } from '@clarusjs/editor'
import { renderHTML, validate } from '@clarusjs/editor/server'

const result = validate(form.get('message'), composerExtensions(), { format: form.get('message-format'), maxLength: 2000 })
if (!result.ok) return new Response(result.error, { status: 422 })
await db.messages.insert({ body: result.doc })

// A page showing messages ships no editor code.
const html = renderHTML(message.body, composerExtensions())
```

## Links

- The guide: https://clarusjs.com/guide/editor-composer
- Whole examples to copy (a chat composer, a comment box): https://ui.clarusjs.com
