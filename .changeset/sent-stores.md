---
'clarusjs': minor
---

`state(initial, { key })` makes a store that is sent to the browser (#836 P2). On the server, `shared(store)` renders the request's value of a keyed store, and a value the request set goes into the page's data block under its key. In the browser, the store starts from that value, so a cart count, a theme or a signed-in user's name is right in the first HTML and stays right once islands attach. `initial` stays the author's value. Stores without a key work as before: they render their initial value and are never sent. Two stores with one key, both set in one request, fail its render, naming the key.
