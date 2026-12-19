---
'clarusjs': minor
---

Typed form values (#1012):

- `form(values, { typed: true })`, opt-in: an empty field reaches the schema and `submit` as `undefined` instead of `''`, so a schema can be written for the real types (`z.number().optional()`). The state keeps `''`. Number and range fields already write numbers, `[(checked)]` booleans and date fields ISO strings; the Forms guide now lists them.
- `clarusjs check` reports a number or range field bound with `[(value)]` to state typed only as `string`: the field writes numbers. Type it `number`, or `number | ''` for one that can be empty.

The forms budget is 4,760 B (was 4,640 B).
