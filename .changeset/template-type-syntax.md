---
'clarusjs': minor
---

New: template expressions accept `!`, `as` and `satisfies` (#1048, #776). `{{ user!.name }}`, `(input)="t = ($event.target as HTMLInputElement).value"`, `{{ x satisfies T }}` and a typed handler parameter (`(e: FocusEvent) => f(e)`) compile in every expression position (`{{ }}`, `[prop]`, `(event)`, attribute holes, `@if`, `@for`, `@await`, `@transition`). The compiler turns the types to spaces, as for `<script lang="ts">`, so the output is JavaScript; `clarusjs check` reads them as written, so a wrong cast is reported at its place and `x!` narrows. Code that is valid JavaScript keeps its JavaScript meaning (`a < b > (c)` is still two comparisons). `<T>x` is an error that says to write `x as T` (next to HTML it reads as a tag), and so is a two-way binding to a cast (`[(value)]="a as B"`); `[(value)]="a!.b"` writes back to `a.b`.
