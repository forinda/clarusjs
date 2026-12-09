---
'clarusjs': patch
---

Signal fixes (#885):

- What an effect creates when it runs again (an `@if` branch, `@for` rows) no longer belongs to whichever island was wiring when the signal changed: a store written by one island's script no longer leaves another island's new rows dead once the first island leaves the page.
- A scope whose `onDispose` cleanup throws still runs its other cleanups (the error is rethrown after): an island leaving the page no longer keeps some of its effects and listeners running.
- An effect that stops itself while it runs has the cleanup that run returns called, rather than kept and never run.
- A `derived()` whose function throws when it's made throws where it's read, not from its declaration (as when it throws later). The runtime reference no longer calls `derived()` eager: it has computed when read since push-pull signals.
- When `batch()`'s function and an effect it runs both throw, or two effects do, the first error (the function's, if it threw) is still thrown and the others are now logged with `console.error` rather than lost.
- When undoing a `scope()` whose function threw also throws, the function's error is what's thrown and the cleanup's is logged; when several cleanups throw, the first is thrown and the rest are logged.
