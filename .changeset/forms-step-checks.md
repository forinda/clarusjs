---
"clarusjs": minor
---

Forms: per-step remote checks. `form(values, { steps: { account: async (values, { signal }) => errors } })` runs a step's check, such as "is this username taken?", when `next()` leaves that step (once its own fields are valid) and once per step on submit, never per keystroke. Errors it returns by path land like the server's: on their fields, focused, in the summary, cleared when the field changes. `f.pending` is true while it runs; moving to another step aborts it through `signal`, and a late answer is ignored. A check that throws keeps the visitor on the step with a form-level error ("This step couldn't be checked. Try again.", or `messages.step`).
