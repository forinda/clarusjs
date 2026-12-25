---
title: "Block editor"
group: "Blocks"
order: 54
description: "A Notion-style page: / inserts a block, the handle drags or turns one into another, to-dos, toggles, callouts, and the page as Markdown."
layout: "/src/layouts/wide.tscl"
---

# Block editor

<block-view name="block-editor">

<iframe src="/view/block-editor" title="Block editor preview" loading="lazy" style="height: 760px"></iframe>

<<< ../../registry/blocks/block-editor/block-editor.tscl

<<< ../../registry/editor.css

</block-view>

## Use it

Copy `block-editor.tscl` into `src/components/` and `editor.css` into `src/components/ui/`, and install `@clarusjs/editor`. Replace `initial` with your page, and save `ed.value` where you keep it.

- **`/`** lists the kinds in `KINDS`, grouped and with their shortcut as a hint.
- **Shortcuts:** `[] ` makes a to-do, `! ` a callout, `---` a divider.
- **Moving:** <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> moves the block with the caret. The ⋮⋮ handle drags it, or, clicked, turns it into another kind.

Check what's saved on the server with `validate()` from `@clarusjs/editor/server`. Use the same list, without the parts that only draw in the browser:

```ts
import {
  base, blockquote, bold, bulletList, callout, code, codeBlock, heading, history, horizontalRule, italic, link,
  listItem, markdownShortcuts, orderedList, strike, taskList, toggle,
} from '@clarusjs/editor'
import { validate } from '@clarusjs/editor/server'

const extensions = [
  base, bold, italic, strike, code, link, heading({ levels: [1, 2, 3] }), blockquote, listItem, bulletList, orderedList,
  taskList, toggle, callout({ emoji: '💡' }), codeBlock, horizontalRule, markdownShortcuts, history,
] // the block's own document list
const result = validate(body, extensions, { format: 'html' })
if (!result.ok) return new Response(result.error, { status: 422 })
```

More variations: [clarusjs-inspo](https://inspo.clarusjs.com/components#block-editor).

<needs name="block-editor" />
