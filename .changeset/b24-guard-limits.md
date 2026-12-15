---
'clarusjs': patch
---

`clarusjs check`: a method type guard (`@if (nav.isGroup(entry)) { … } @else { {{ entry.href }} }`) narrows a readonly input on its false side, as a plain function's does (#1505), and a guard in `<script>` code (`if (isGroup(props.entry)) … else props.entry.href`) does too. A method that declares a `this` parameter still type-checks there.
