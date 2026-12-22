---
'clarusjs': minor
---

A form posts meaningful data before JavaScript and without it (#1754, part 1):

- A field bound with `[(value)]` or `[(checked)]` gets a `name` from its path (`[(value)]="signup.email"` → `name="email"`, in a `@for` `rows.0.qty`), unless it has a name of its own, is bound to the whole value, or to a component's `@model`. A field that may hold a secret is never named for you (a password, a `[type]` or `[autocomplete]` known only when rendered, an `autocomplete` of `current-password`, `new-password`, `one-time-code` or `cc-…`, a `[...]` spread, a component's root field), since a `GET` puts its fields in the URL: give it its `name` in a form that posts. A radio isn't named either (radios of one name group across the page): give its group a `name`.
- A `defineHandler()` body sent as form data parses dotted names to nested data (`rows.0.qty=2` → `{ rows: [{ qty: '2' }] }`; keys `0` to `n-1` make an array). **Behaviour change:** a handler that read a dotted key as it was sent (`body['user.email']`) now gets `body.user.email`. A name stays as sent when it collides with another, has an empty part, a `__proto__`, `constructor` or `prototype` part, or more than 32 parts.
