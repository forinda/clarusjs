---
'clarusjs': minor
---

A page's islands share one copy of large data (#837 P1). A prop or state value whose JSON is over 1 KB goes once into the page's data block, `<script type="application/json" id="cl-data">`, and every island given the same object (two islands, an outer and an inner island, a prop and the `state()` made from it) refers to it with `{"$cl":"r","v":N}` instead of carrying its own copy, escaped into an attribute. Small values stay inline, so a page whose islands get small props has no block. A fragment carries its block at the end of its swap region. Each island still gets its own copy in the browser. HTML contract: the block is a new, additive part (docs/architecture.md §5, Page data).
