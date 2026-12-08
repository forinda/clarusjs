---
"clarusjs": patch
---

In a multistep form, Enter in a field of a step before the last means Next: the engine checks that step and moves on. It used to submit the whole form, showing every later step's errors on a step the visitor hadn't seen yet, or sending the form from the first step when every step was already valid. Any submit on such a step means Next, including a click on a submit button placed there: a step that should send the whole form early calls `f.submit()` from its button instead.
