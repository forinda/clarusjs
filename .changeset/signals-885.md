---
'clarusjs': patch
---

Signal fixes (#885):

- What an effect creates when it runs again (an `@if` branch, `@for` rows) no longer belongs to whichever island was wiring when the signal changed: a store written by one island's script no longer leaves another island's new rows dead once the first island leaves the page.
- A scope whose `onDispose` cleanup throws still runs its other cleanups (the error is rethrown after): an island leaving the page no longer keeps some of its effects and listeners running.
- An effect that stops itself while it runs has the cleanup that run returns called, rather than kept and never run.
