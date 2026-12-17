---
'clarusjs': minor
---

`resource({ retry })` takes `when(error, attempt)` (#1103), deciding whether a failure is worth another attempt. **Behaviour change:** by default a 4xx answer (except 408 and 429) and an abort are no longer retried, since asking again won't change them; network errors, 5xx answers and timeouts are retried as before. Pass `when: () => true` for the old behaviour.
