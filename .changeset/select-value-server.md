---
"clarusjs": patch
---

`<select [value]="v">` now marks the matching option `selected` in the server HTML, as `[(value)]` already did, so the page shows the right choice before the island attaches, and in a component without a script, where the binding never runs in the browser. It wrote a `value` attribute on the `<select>`, which browsers ignore, so the first option showed. Neither binding writes that attribute any more. An option without a `value` attribute matches by its text.
