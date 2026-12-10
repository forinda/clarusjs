---
'clarusjs': patch
---

A fill that only forwards a slot (`@slot('title') { <slot name="title" /> }`, or `<slot />` as a component's content) passes the outer fill through. When the wrapper's own caller leaves that slot unfilled, the inner component's fallback now shows: before, the wrapper always passed a fill, so the fallback was lost and the fill's whitespace defeated `:empty`, and a forwarded scoped slot (`@slot('cell', { row }) { <slot name="cell" [row]="row" /> }`) rendered empty cells. The data the forwarding `<slot>` passes reaches the outer fill, a fallback written on the forwarding `<slot>` is used as the fill when nothing fills it, and the whitespace around a forwarding `<slot>` is no longer rendered. A fill with any other content, blank ones included, is used as written.
