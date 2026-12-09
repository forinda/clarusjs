---
"clarusjs": patch
---

`(window:resize)` and `(document:keydown)` listened on the element for an event of that literal name, which never comes, and compiled silently. The compiler now warns where each is written, saying to add the listener to `window` or `document` in the script, and so does a new lint rule, `event-name` (a warning), for `clarusjs check` and editors. `(document:keydown.esc)` is no longer also reported as a key on an event without keys. On a component or a custom element they're not reported: those can dispatch an event by that name (`defEvents<{ 'document:keydown': … }>()`).
