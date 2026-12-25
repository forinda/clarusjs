---
title: "Holes"
group: "Templates"
order: 3
description: "Print values in templates with {{ }} holes; they are always escaped."
---

# Holes

<p class="td-lead"><code verbatim>{{ }}</code> holes print the value of a JavaScript expression, always escaped.</p>

```tscl
<p>{{ user.name }} has {{ items.length }} items.</p>
<p>{{ count > 1 ? 'many' : 'one' }}</p>
```

`null` and `undefined` print nothing. An array or a plain object prints as JSON, indented by two spaces (a `Map` or a `Set` too, labelled `Map(n)` or `Set(n)`), which is handy while debugging; wrap it in `<pre>` to keep the indentation. Anything else prints as `String()` gives it, so a `Date` or an object with its own `toString()` uses that. The server and an island show the same text.

```tscl :playground
<script lang="ts">
  let user = state({ name: 'Ada', tags: ['admin'] })
</script>
<div>
  <pre>{{ user }}</pre>
  <button type="button" (click)="user = { ...user, tags: [...user.tags, 'editor'] }">Add a tag</button>
</div>
```

<display-demo />

HTML in a value is shown as text, never as markup. To show the characters `{` and `}` themselves, see [Verbatim](/guide/verbatim).
