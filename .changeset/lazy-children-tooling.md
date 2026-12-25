---
'@clarusjs/language-server': minor
'@clarusjs/prettier-plugin': minor
---

`@placeholder { … }` after an `@if` (#1315): the language server completes it and reads it as a block's follower, and Prettier keeps it on the `@if`'s line as it does `@else`.
