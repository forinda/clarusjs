---
'clarusjs': patch
---

Editor recovery: a syntax error that starts a new statement in a `<script>` (`const a = 1;` then a stray `@` line) leaves out only its own line, no longer the finished statement before it, so `a` stays declared.

`useId()` imported under another name (`import { useId as uid }`), and a top-level `let id = useId()` the script never assigns again, now go to the browser with the island's state, so attach reuses the server's id instead of making a new one; a script that only makes ids this way is not an island.

An id declared beside other names (`const id = useId(), title = 'Name'`) goes to the browser with the island's state too, as it does in a declaration of its own.

`clarusjs check`: a type guard inside a method call's receiver that is tested (`@if ((isGroup(entry) ? seen : done).has(entry))`, or the same in `<script>` code or a handler) no longer produces broken TypeScript and a run of "';' expected" errors.

`clarusjs check`: a `this is T` method guard called with an argument that isn't a name (`@if (box.isReady(true))`) narrows `box` again, as it did before method guards narrowed their argument.
