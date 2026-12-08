---
"clarusjs": patch
---

A handler that is only a function, `(click)="increment"`, `(click)="cart.add"` or `(click)="(e) => pick(e)"`, is now called with `$event`, as in Vue, on elements and on a component's events. It compiled to a statement that only named the function, so it did nothing and nothing reported it. `clarusjs check` types it as that call, so a handler that isn't a function (`(click)="count"`) is an error where it's written.
