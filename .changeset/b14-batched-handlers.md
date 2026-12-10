---
'clarusjs': minor
---

An island's event handlers update the page once per event (#1299): all the writes one event's handlers make (on the element and on others further out, in that island; an island inside another updates in its own batch, first) run each effect they affect once, after the handlers, as in Vue, Svelte and Solid. Before, every write updated at once, so an effect reading two states written in one handler ran twice, once with a mix of old and new values. A handler that writes state and then reads the DOM it changes now sees it as it was; read it after an `await` or in an `effect()`. `batch(fn)` returns what `fn` returns. The browser runtime grows by 8 B gzip.
