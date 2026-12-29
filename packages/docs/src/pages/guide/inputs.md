---
title: "Inputs"
group: "Templates"
order: 2
description: "Declare what a component receives with defProps<T>() in its script: typed, documented, with defaults. Or with @input, without a script."
---

# Inputs

<p class="td-lead">A component declares what it receives in its script, with <code>defProps&lt;T&gt;()</code>: one input per member of a TypeScript type, with its JSDoc and defaults.</p>

::: code-group
```tscl [TypeScript]
<script lang="ts">
  import type { User } from '../domain/user'
  const { user, size = 'sm' } = defProps<{ user: User; size?: 'sm' | 'lg' }>()
</script>

<p class="{{ size }}">{{ user.name }}</p>
```
```tscl [JavaScript]
<script>
  /**
   * @typedef {object} Props
   * @property {{ name: string }} user - Whose card it is.
   * @property {'sm' | 'lg'} [size]
   */
  /** @type {Props} */
  const { user, size = 'sm' } = defProps()
</script>

<p class="{{ size }}">{{ user.name }}</p>
```
```tscl [Without a script]
@import type { User } from '../domain/user'
@input user: User
@input size: 'sm' | 'lg' = 'sm'

<p class="{{ size }}">{{ user.name }}</p>
```
:::

- **By name:** `const { user, size = 'sm' } = defProps<T>()` declares the inputs and reads them as `user` and `size`. They stay up to date when the parent passes new values: the compiler binds the names. Each name is the prop's own (no renaming, no `...rest`).
- **Or as one object:** `const props = defProps<T>(() => ({ size: 'sm' }))` reads them as `props.user` and `props.size`, also always current. The defaults are a function returning them.
- **Defaults:** only optional members take one, in the pattern or in the callback, not both for one prop. A default for a required prop, or for one that doesn't exist, is an error. An input with a default is optional for the parent.
- **The type** is written inline or declared in the script, as an `interface` or object type: the compiler reads its members. Its members can use any type, imported ones too (`import type`). An imported type works destructured (`const { name } = defProps<Props>()`: the pattern names the props, each typed as the import's member) {since=0.37.0}; as one object (`const props = defProps<Props>()`), it can't be imported, and the error says so.

`clarusjs check` verifies every use of a component, in `.tscl` and Markdown pages, against its inputs.

::: tip Renamed in 0.25
`defProps()` was `props()` until 0.25. The old name is an error since 0.38; `clarusjs migrate` renames the calls.
:::

## Names that aren't variable names

A prop may be named with a reserved word (`class`, `default`, `for`) or with a name that isn't an identifier at all (`data-x`). Neither can be a variable, so read it from the object, as `props.class` or `props['data-x']`:

::: code-group
```tscl [tone-badge.tscl]
<script lang="ts">
  const props = defProps<{ for: string; 'data-tone'?: string }>(() => ({ 'data-tone': 'info' }))
</script>
<label [for]="props.for" [title]="props['data-tone']">Name</label>
```
:::

A parent passes them as any other prop: `<tone-badge for="name" data-tone="warn" />`. They can't be destructured (`const { for } = defProps<T>()` isn't valid JavaScript), and `@input for` is an error that says to declare the prop in `defProps<T>()` and read `props.for`.

`class` and `style` on a component's tag always go to its root element, never to a prop, so declaring a `class` or `style` prop is a warning: name a prop for a style choice `tone` or `variant` instead.

## Documenting inputs {since=0.20.0}

A `/** … */` comment on a member documents that input, as JSDoc does in TypeScript. Editors show it on hover and in completion, inside the component and wherever it's used, so the people using a component see what a prop is for, not only its type:

```tscl
<script lang="ts">
  interface Props {
    /** The person's name, as shown on the card. */
    name: string
    /**
     * Age in years.
     * @default 0
     */
    age?: number
  }
  const { name, age = 0 } = defProps<Props>()
</script>
```

The comment is for editors and `clarusjs check`; it never reaches the page.

## Writing back and sending

A component's script declares the rest of its API the same way, one factory each:

- **`defModel<T>(default?)`:** a two-way input, written back to the parent: `let open = defModel<boolean>(() => false)` is bound by a parent with `[(open)]`. See [Forms](./forms.md). Its options `{ get, set }` change what it reads and what it keeps ([reference](/reference/runtime#defmodel)).
- **`defEvents<T>()`:** what it sends its parent: `const emit = defEvents<{ pick: string }>()`, then `emit('pick', id)`. See [Events](./events.md).
- **`defContext(key)`:** a value a component around it provides. See [Context](./context.md).

## In JavaScript {since=0.21.0}

In a plain `<script>`, the same factories are typed with JSDoc, as checked JavaScript is (the second tab at the top of this page). The type is the `@type` above the statement, written inline or naming a `@typedef` in the script:

```tscl
<script>
  /** @typedef {{ name: string, size?: 'sm' | 'lg' }} Props */
  /** @type {Props} */
  const props = defProps(() => ({ size: 'sm' }))
</script>
```

- **`@typedef {object}` with `@property` lines** documents each prop: the text after the name (`- Whose card it is.`) is its JSDoc, shown on hover and in API tables. `[name]` makes it optional.
- **`@typedef {{ … }}`** or an inline `@type {{ … }}` is the shorter form, without a description per prop.
- **Types from a `.ts` file:** an inline `import()` type (`@property {import('../domain/user').User} user`), or a JSDoc `@import` tag above the declaration: `/** @import { User } from '../domain/user' */`, then `{{ user: User }}`.
- **Destructured, the pattern names the props:** `const { title, level = 2 } = defProps()` needs no type at all (they're `any`, and `level` optional).
- `defModel()` takes its type the same way (`/** @type {boolean} */` above `let open = defModel(() => false)`), and `defEvents()` needs one: `/** @type {{ pick: string }} */` above `const emit = defEvents()`.

They're the same inputs, typed the same way: `clarusjs check` reports a wrong type inside the component and from its parents. [`clarusjs migrate`](/reference/cli#clarusjs-migrate) keeps a JavaScript component JavaScript, and writes this form.

## Without a script

A component with no script declares its inputs with `@input` lines at the top of the file, as in the last tab at the top of this page. They're the same inputs: a parent can't tell the two forms apart, and both forms are stable syntax.

An input with a default is optional. Without one, a `?` after its name makes it optional all the same {since=0.44.0}, as `label?: string` does in `defProps<T>()`: it's `undefined` when the parent leaves it out.

```tscl
@input count?: number
<b>{{ count ?? 'none' }}</b>
```

An input's type and default can span lines while a bracket is open, and function types keep their `=>`:

```tscl
@input options: {
  size: 'sm' | 'lg'
  label?: string
} = { size: 'sm' }
@input onPick: (id: string) => void
@input format: (n: number) => string = (n) => n.toFixed(2)
```

`@import type` brings in types for inputs; it's erased from the compiled output. A `/** … */` comment on the line before an `@input` (or `@model`, `@context`, `@type`, `@interface`) documents it, as on a member above:

```tscl
/** The person's name, as shown on the card. */
@input name: string
/**
 * Age in years.
 * @default 0
 */
@input age: number = 0
```

A `/** … */` with markup after it, rather than a directive, is page text as before.

### Types in the file

A type only this component's inputs need can live in the file, with `@type` and `@interface`, as in TypeScript:

```tscl
@interface User<Role = string> {
  name: string
  role: Role
}
@type Size = 'sm' | 'lg'
@type Flags<K extends string> = { [P in K]: boolean }
@input user: User<'admin' | 'guest'>
@input size: Size = 'sm'
```

Any TypeScript type works: unions, generics, mapped and conditional types, `infer`. A declaration continues onto the next lines while a bracket is open. Both are erased from the compiled output and checked by `clarusjs check`, with errors at their line.

They are local to the file. Other files see them only through the component's inputs, so they never leak into anyone else's names. A type several files share belongs in a `.ts` file, brought in with `@import type`. (In a script, a `type` or `interface` is local the same way.)

To convert a component from `@input` lines to `defProps<T>()`, run [`clarusjs migrate`](/reference/cli#clarusjs-migrate).
