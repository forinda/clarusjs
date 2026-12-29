---
'@clarusjs/prettier-plugin': patch
---

A block whose body starts with a hole, such as `@else {{{ m.t }}}` or `@placeholder {{{ m.t }}}`, formats again. The plugin read the block's `{` and the hole's `{{` as one hole, lost count of the block's braces, and stopped with "Unexpected closing block".
