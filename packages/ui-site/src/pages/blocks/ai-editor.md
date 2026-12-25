---
title: "AI editor"
group: "Blocks"
order: 53
description: "An editor with AI help: a suggestion at the caret after a pause, actions that stream in as a word diff to accept or reject, and @ mentions."
layout: "/src/layouts/wide.tscl"
---

# AI editor

<block-view name="ai-editor">

<iframe src="/view/ai-editor" title="AI editor preview" loading="lazy" style="height: 620px"></iframe>

<<< ../../registry/blocks/ai-editor/ai-editor.tscl

<<< ../../registry/editor.css

</block-view>

## Use it

Copy `ai-editor.tscl` into `src/components/` and `editor.css` into `src/components/ui/`, and install `@clarusjs/editor`. The mock provider is marked in the source. Replace `complete(before, signal)`, which gives the continuation at the caret, and `act(action, text, signal)`, which gives an action's result, with calls to your model. Both return a stream (an async iterable of text), or `complete` a promise. Abort when `signal` does.

- **Ghost text** comes from `ghostText()`.
- **The diff** comes from `propose()` with `pendingChanges`. While a change is pending the editor is read-only; accepting it is one undo step.

Check what's saved on the server with `validate()` from `@clarusjs/editor/server`. Use the same list, without the AI extensions, which never reach the document:

```ts
import { base, bold, code, history, italic, link, mention } from '@clarusjs/editor'
import { validate } from '@clarusjs/editor/server'

const extensions = [base, bold, italic, code, link, mention, history] // the block's own document list
const result = validate(body, extensions, { format: 'html' })
if (!result.ok) return new Response(result.error, { status: 422 })
```

More variations: [clarusjs-inspo](https://inspo.clarusjs.com/components#agentic-editor).

<needs name="ai-editor" />
