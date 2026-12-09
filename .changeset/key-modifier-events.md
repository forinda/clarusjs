---
'clarusjs': patch
---

The error for a key modifier on an event without keys (`(click.enter)`) names every event that takes keys: (keydown), (keyup) and (keypress). It left out (keypress).
