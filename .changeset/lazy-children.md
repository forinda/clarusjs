---
'clarusjs': minor
---

A child component imported with `?lazy` (`import Chart from './chart.tscl?lazy'`) stays out of its island's chunk: the browser imports it the first time an `@if` branch holding it is picked (#1315). Until it arrives the branch shown before stays, or the `@if`'s new `@placeholder { … }` block shows. `?lazy&prefetch=idle` starts the import once the browser is idle. The server renders the child as before, so the HTML contract is unchanged. A `?lazy` child in a `@for` row or an `@await` branch, and a `@placeholder` on an `@if` without one, are compile errors. The syntax is an addition.
