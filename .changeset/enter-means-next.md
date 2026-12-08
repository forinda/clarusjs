---
"clarusjs": patch
---

In a multistep form, Enter in a field of a step before the last means Next: the engine checks that step and moves on. It used to submit the whole form, showing every later step's errors on a step the visitor hadn't seen yet, or sending the form from the first step when every step was already valid.
