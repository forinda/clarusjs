### Common mistakes

These fail to compile, with `file.tscl:line:col` and a message that says what to do:

```tscl wrong
@if loggedIn {<p>Hi</p>}
```

```tscl right
<script lang="ts">
  const { loggedIn = false } = defProps<{ loggedIn?: boolean }>()
</script>
<header>
  @if (loggedIn) {
    <p>Hi</p>
  }
</header>
```

A prop belongs to the parent: it is read-only. Copy it into state to change it.

```tscl wrong
<script lang="ts">
  const { count = 0 } = defProps<{ count?: number }>()
  function add() {
    count++
  }
</script>
<button type="button" (click)="add()">{{ count }}</button>
```

```tscl right
<script lang="ts">
  const { count = 0 } = defProps<{ count?: number }>()
  let n = state(count)
  function add() {
    n++
  }
</script>
<button type="button" (click)="add()">{{ n }}</button>
```

An event handler that changes something needs that state declared in a `<script>`: `state()` is what makes the
component an island, so the handler runs in the browser.

```tscl wrong
<button type="button" (click)="open = !open">Toggle</button>
```

```tscl right
<script>
  let open = state(false)
</script>
<button type="button" (click)="open = !open">{{ open ? 'Hide' : 'Show' }}</button>
```

`[(value)]` binds form fields only (`<input>`, `<select>`, `<textarea>`; `[(checked)]` on a checkbox).

```tscl wrong
<script>
  let text = state('')
</script>
<div [(value)]="text"></div>
```

```tscl right
<script>
  let text = state('')
</script>
<label>Note <input [(value)]="text" /></label>
```

These compile, but are wrong:

- **Changing state through another name.** `items.push(x)`, `form.name = 'a'` on a state, and `t.done = true` on a
  `@for` row in a handler update the page (the compiler writes a copy), but a change through another name doesn't:
  `const t = todos[0]; t.done = true`, or a `find()` or `forEach()` callback. Write it through the state:
  `todos[i].done = true`. In development such a change throws a `TypeError`.
- **Focusing what a handler just showed.** An event's writes reach the page after its handlers return, so in
  `open = false; trigger.focus()` the trigger is still `inert` (or `hidden`, or not inserted by an `@if` yet) and the
  call does nothing. Await `tick()` from `clarusjs/runtime` first: `open = false; await tick(); trigger.focus()`. The
  same goes for `scrollIntoView()`, `showModal()` and `select()`.
- **`@for` without `track`.** Rows are matched by position, so a row's state moves to another item when the list
  changes order. `clarusjs check` warns; use `track item.id` (or another unique key).
- **Other frameworks' habits.** There is no `useState`, `ref()`, `this` or `className`: use `state()`, plain
  variables and `class`. `clarusjs check` reports names that don't exist.
- **Images, labels and buttons without names.** `clarusjs check` lints them: give every `<img>` an `alt` (`alt=""`
  for decoration), every `<label>` a field, every button and link text or `aria-label`.
