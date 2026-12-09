---
"clarusjs": patch
---

In `class="card {{ wide && 'wide' }}"`, a `false`, `null` or `undefined` part now renders nothing, on the server and in islands, instead of the text `false`. Parts still concatenate (`btn-{{ size }}`), and `0` stays `0`. Other attributes keep `false` as text.
