---
title: "Rich text editor"
group: "Blocks"
order: 52
description: "A document editor: headings, lists, quotes and code; a toolbar that folds into More, a bubble on selection, / for blocks, HTML and Markdown out."
layout: "/src/layouts/wide.tscl"
---

# Rich text editor

<block-view name="rich-text-editor">

<iframe src="/view/rich-text-editor" title="Rich text editor preview" loading="lazy" style="height: 760px"></iframe>

<<< ../../registry/blocks/rich-text-editor/rich-text-editor.tscl

<<< ../../registry/editor.css

</block-view>

## Use it

Copy `rich-text-editor.tscl` into `src/components/` and `editor.css` into `src/components/ui/`, and install `@clarusjs/editor`. Replace `initial` with your document and save `html` (or `markdown`) where you keep it. The block names every extension it mounts in `extensions`. Change that list to change what the editor can hold, and keep the toolbar's and the `/` menu's commands to what it has. Check what's saved on the server with `validate()` from `@clarusjs/editor/server`, with the same list:

```ts
import {
  base, blockquote, bold, bulletList, code, codeBlock, heading, history, horizontalRule, italic, link, listItem,
  markdownShortcuts, orderedList, strike,
} from '@clarusjs/editor'
import { validate } from '@clarusjs/editor/server'

const extensions = [
  base, bold, italic, strike, code, link, heading({ levels: [1, 2, 3] }), blockquote, listItem, bulletList, orderedList,
  codeBlock, horizontalRule, markdownShortcuts, history,
] // the block's own list (its placeholder is only for the browser)
const result = validate(body, extensions, { format: 'html' })
if (!result.ok) return new Response(result.error, { status: 422 })
```

More variations: [clarusjs-inspo](https://inspo.clarusjs.com/components#rich-text).

<needs name="rich-text-editor" />
