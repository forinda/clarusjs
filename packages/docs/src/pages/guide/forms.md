---
title: "Forms"
group: "Interactivity"
order: 7
description: "Bind form fields two ways with [(value)] and defModel(), keep one state object, and reset or undo without cloning."
---

# Forms

<p class="td-lead">A form is one piece of state, written back as people type. <code>[(value)]</code> binds a field two ways; field components declare the input they may write with <code>defModel&lt;T&gt;()</code>.</p>

## Native fields

`[(value)]` on an `<input>`, `<textarea>` or `<select>`, and `[(checked)]` on a checkbox, show a value and write it back. On radios, `[(value)]` binds the group to one value: a radio is checked when the value equals its own, and picking it writes its own:

```tscl :playground
<script>
  let form = state({ name: '', plan: 'free', updates: false })
</script>
<input [(value)]="form.name">
<label><input type="radio" name="plan" value="free" [(value)]="form.plan"> Free</label>
<label><input type="radio" name="plan" value="pro" [(value)]="form.plan"> Pro</label>
<input type="checkbox" [(checked)]="form.updates">
```

More kinds of fields:

- **A group of checkboxes** binds an array with `[(value)]` on each: a checkbox is checked when the array includes its value, and toggling adds or removes it (`<input type="checkbox" value="news" [(value)]="form.topics">`). An object value (`[value]="option"`) is compared by value, not identity {since=0.44.0}: the box of `{ id: 1 }` is checked when the array holds an equal object (the same keys and values, dates, maps and sets included), and the element gets no `value` attribute. A single checkbox is a boolean, with `[(checked)]`.
- **`<select multiple>`** with `[(value)]` binds an array of the selected values. For a long list, the [combobox](#a-combobox) below searches as you type; the demo's Languages uses it.
- **Number and range inputs** write numbers. A field that isn't a number, such as an empty one, stays a string.
- **While an input method composes text** (Japanese, Chinese, Korean…), nothing is written; the composed text is, when it's done.
- **Modifiers** {since=0.38.0} on a text field's or a `<textarea>`'s `[(value)]`, as Vue's: `.trim` writes the text without the spaces around it (what's typed stays as typed, so a space between two words isn't lost), `.number` writes a number from a text field (text that isn't one stays a string, as in a number field), and `.lazy` writes once the field is left (`change`) instead of on each keystroke. They combine: `<textarea [(value.lazy.trim)]="bio">`. A misspelled one, or one elsewhere (a checkbox, a select, a component), is an error where it's written.
- **A bound `<select>`'s options** (`[(value)]` or `[value]`) render `selected` on the server, so the choice shows before any JavaScript, and in a component without a script. An option without a `value` matches by its text.
- **A `<select>` bound to a number** writes a number {since=0.43.1}: with `let size = state(2)`, picking `<option [value]="3">` writes `3`, not `"3"` (for `multiple`, by the array's first item). Bound to text, it writes text.
- **Radios, checkboxes and number fields need a static `type`** to bind this way; a field whose `[type]` is bound (text or email) binds as text.

The target is a state variable or a property path of one. A write replaces the state, copy-on-write: typing in the first field runs `form = { ...form, name: value }`. Nothing is changed in place.

## Field components

::: tip Renamed in 0.25
`defModel()` was `model()` until 0.25. The old name is an error since 0.38; `clarusjs migrate` renames the calls.
:::

Inputs are read-only: a component never writes what its parent gives it. The one exception is a model, declared in its script with `defModel<T>()`, which a parent binds with `[(…)]`:

::: code-group
```tscl [TypeScript]
{{-- text-field.tscl --}}
<script lang="ts">
  const { label } = defProps<{ label: string }>()
  /** The field's text. */
  let value = defModel<string>(() => '')
</script>
<label>{{ label }} <input [(value)]="value"></label>

{{-- the form --}}
<text-field [label]="'Name'" [(value)]="form.name" />
```
```tscl [JavaScript]
{{-- text-field.tscl --}}
<script>
  /** @type {{ label: string }} */
  const { label } = defProps()
  /**
   * The field's text.
   * @type {string}
   */
  let value = defModel(() => '')
</script>
<label>{{ label }} <input [(value)]="value"></label>

{{-- the form --}}
<text-field [label]="'Name'" [(value)]="form.name" />
```
```tscl [Without a script]
{{-- text-field.tscl --}}
@input label: string
@model value: string = ''
<label>{{ label }} <input [(value)]="value"></label>

{{-- the form --}}
<text-field [label]="'Name'" [(value)]="form.name" />
```
:::

The model is named like its variable: `let value` is the model `value`, bound as `[(value)]`. Its default is a function returning it, used when no parent binds it, or when the parent's value is `undefined`. Then the field shows the default, but the parent's value stays `undefined` until the field writes.

When the field writes `value`, the write goes to the form, which updates its state, and the new value comes back to the field as an input, in place. The form stays the one owner of the data. A field with no parent binding it (an island on its own) keeps the value itself.

`clarusjs check` makes sure `[(x)]` names a model of that component, and that the target can be written: binding to a read-only input is an error.

### Without a script

A component without a script declares a model with `@model` (the second tab above), as it declares inputs with `@input`. It's the same model to the parent. A model makes a component an island even without a script: it writes its value back to the parent.

## A combobox

A text field that filters a list as you type, for one pick or several. It's a part of [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts) (`@import uiCombobox from '@clarusjs/ui-primitives/combobox.tscl'`), headless, and one `.tscl` file you can copy instead: [`combobox.tscl`](https://github.com/forinda/clarusjs/blob/main/packages/ui-primitives/src/combobox.tscl), also in the [playground](/repl) as *Combobox*. Bind one pick with `[(value)]`, or several with `[multiple]="true"` and `[(values)]`:

```tscl
@import uiCombobox from '@clarusjs/ui-primitives/combobox.tscl'

<ui-combobox [id]="'country'" [label]="'Country'" [options]="countries" [(value)]="form.country" />
<ui-combobox [id]="'languages'" [label]="'Languages'" [options]="languages" [multiple]="true" [(values)]="form.languages" />
<ui-combobox [id]="'city'" [label]="'City'" [src]="'/api/cities'" [(value)]="form.city" />
```

<combobox-demo />

- **Keyboard:** ↑ and ↓ move through the options, Home and End jump, Enter picks, Esc closes, and Backspace in an empty search removes the last pick.
- **Accessible:** the input is a `role="combobox"` that points to its `role="listbox"`; the highlighted option is its `aria-activedescendant`, picked ones are `aria-selected`, and "No match" is announced.
- **Two models:** `value` (a string) and `values` (a list). Each binds two ways with its own type, so `clarusjs check` knows a single pick is a string.
- **Options from the server:** give `[src]` a URL instead of `[options]`. Typing asks `src?q=<search>` for a JSON list of `{ value, label }`, 200 ms after the last key; each search is cached, and an older one in flight is cancelled when a newer one starts (it's a [`resource()`](/guide/fetching)). "Searching…" and errors show in its status line. The demo's City searches [an endpoint](https://github.com/forinda/clarusjs/blob/main/packages/docs/src/pages/api/demo-cities.ts) of this site.
- **Give each one its own `id`:** its listbox and options are named after it.

## Reset and undo

State is replaced, never changed in place, so a previous state is simply the old value. Nothing needs cloning:

```tscl :playground
<script>
  let form = state({ name: '', email: '' })
  const initial = form                              // the starting value
  const changed = derived(() => form !== initial)
  let past = state([])

  function reset() { form = initial }
  function remember() { past = [...past, form] }    // before a change you may want to undo
  function undo() { form = past.at(-1) ?? initial; past = past.slice(0, -1) }
</script>
```

Take the starting value from the state (`const initial = form`), not from the object you passed to `state()`. In the browser, an island's state is restored from what the server rendered, so it's a copy.

Try it: fill in the form, then reset it.

<signup-form />

## Large forms

The same pieces scale: one state object for the whole form, sections as nested objects, and paths for everything.

```tscl
<script>
  let order = state({
    customer: { name: '', email: '' },
    lines: [{ id: 1, item: 'Notebook', qty: 1, price: 4 }],
  })
  const total = derived(() => order.lines.reduce((sum, line) => sum + Number(line.qty) * Number(line.price), 0))
  const f = form(order, { schema: orderSchema, submit: (values) => send(values) })
  const nextId = () => Math.max(0, ...order.lines.map((line) => line.id)) + 1 // from the lines, which an edit in dev keeps
  function addLine() { order = { ...order, lines: [...order.lines, { id: nextId(), item: '', qty: 1, price: 0 }] } }
  function removeLine(index) { order = { ...order, lines: order.lines.filter((_, i) => i !== index) } }
</script>

<form method="post" action="/api/orders" [engine]="f">
<text-field [label]="'Name'" [error]="f.error('customer.name')" [show]="f.shown('customer.name')" [(value)]="order.customer.name" />
@for (line of order.lines; track line.id) {
  <input [name]="'lines.' + $index + '.item'" [(value)]="order.lines[$index].item">
  <button type="button" (click)="removeLine($index)">×</button>
}
<button>Send</button>
</form>
```

- **Repeating groups.** Bind a row's field through the list and its index: `[(value)]="order.lines[$index].item"`. A write replaces that one line and the list around it, copy-on-write. Binding the row variable itself (`line.item`) is an error, because it would only change the row's copy. In a nested loop, name the outer row's index with `let s = $index` and bind through both indexes ([Nested loops](/guide/lists#nested-loops)). Give each row's field a `name` too, built from the index (`[name]="'lines.' + $index + '.item'"`), or the form posts without that line when JavaScript is off; the dotted path is the one the engine uses for the field's errors.
- **Adding and removing** replaces the list: `[...lines, next]`, `lines.filter(…)`. Give each line an id and key the rows by it (`track line.id`). With `track $index`, removing line 1 keeps the first row and gives it line 2's values, and that row's touched state and errors stay with it, so an untouched line can show an error. A list of plain values (`['a', 'a', 'b']`) has nothing to key two equal rows apart: removing one of two equal values can move its error onto its twin. Make the rows objects with an id (`{ id, tag }`) when they can repeat.
- **Derived values** such as totals are `derived()`. They recompute when the parts they read change, and nothing else does.
- **Validation** is the forms engine's: `form(order, { schema })` on `[engine]` puts each error on the field with its path, once the field was left or after a submit ([Form validation](/guide/form-validation)). Keep the schema in a `.ts` module so the server can run the same rules. A component that shows its own error, like `text-field`, gets the message from `f.error(path)` and when to show it from `f.shown(path)`. `f.dirty` says whether anything differs from the start, for an "unsaved changes" note.
- **Numbers from number fields.** On `<input type="number">` and `type="range"` (a static `type`), `[(value)]` writes a number; a field that isn't one yet (empty, or `-` while typing) writes its text, `''`. So type such state `number`, or `number | ''` to say it can be empty (`clarusjs check` reports a number field bound to `string` state); `Number(line.qty)` reads an empty one as 0. A date field writes its ISO date, `'2026-12-19'` (`datetime-local`: `'2026-12-19T09:30'`). Text fields (text, email, a textarea…) write the text, as the browser gives it. With `form(order, { typed: true })` an empty field reaches the schema and `submit` as `undefined` instead of `''`, so `z.number().optional()` takes it as written; the state keeps `''` {since=0.35.0}. Checkboxes, radios and selects write what the top of this page describes: a boolean, a list for a checkbox group or a multiple select, the radio's or option's value.
- **Sections as components.** A section with many fields can be its own component with an object model (`let value = defModel<Address>()`): `<address-fields [(value)]="order.shipping" />`, where its fields bind `[(value)]="value.street"`. Each write replaces the section, which writes it back to the order.
- **Submitting.** With the engine, its `submit` gets the one object once everything is valid, and server errors it returns land on their fields. Without it, `(submit.prevent)="send(order)"` posts the object as JSON and keeps the page where it is (`.prevent`: [Events](/guide/events#modifiers)). Without JavaScript the form still posts the usual way, to its `action`, the fields that have a `name`: see [Forms without JavaScript](/guide/forms-without-js).
- **Unbound fields.** A form whose fields aren't bound one by one reads them on submit with `$values`: `(submit.prevent)="send($values)"` gets `{ email: '…', tags: ['a', 'b'] }`, by each field's `name`. A name used more than once gives a list, and the button that submitted counts, as when the form posts.

A copy per keystroke is cheap: only the changed path is new, and the rest is shared. Even a form with hundreds of fields stays quick.

Try it: add lines, change quantities, remove one, send, reset.

<order-form />
