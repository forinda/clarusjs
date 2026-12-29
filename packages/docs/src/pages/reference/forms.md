---
title: "clarusjs/forms"
group: "APIs"
order: 4
description: "form() and its types: the exact contract of the forms engine, with parameters, the engine's members, caveats and usage."
---

# clarusjs/forms

<p class="td-lead">A headless forms engine. For the how-to with live forms, see <a href="/guide/form-validation">Form validation</a>.</p>

```ts
import { form } from 'clarusjs/forms'
```

## form()

```ts
form<T>(values: Signal<T> | T, options?: FormOptions<T>): Form<T>
```

The engine for a form. Connect it to a `<form>` with `[engine]="f"`. It validates the fields bound to `values`, using native constraints, a Standard Schema, and errors from the server. It shows each error on its field, and runs `submit` once everything is valid.

### Parameters

- **`values`**: the form's state: a component's `state()`, or a store's. Fields bind to it with `[(value)]` and `[(checked)]`.
- **`options`** (optional):
  - **`schema`**: a [Standard Schema](#standardschema) for the whole object. Its issues land on their fields by path. It can be sync or async.
  - **`typed`** {since=0.35.0} (default `false`): an empty field reaches the schema and `submit` as `undefined`, not `''`; the state keeps `''`. Number and range fields write numbers and date fields ISO strings either way ([Forms](/guide/forms)). `submit` then gets `Typed<T>`: a string may be `undefined`, `number | ''` is `number | undefined`, nested fields and rows too.
  - **`show`** (default `'blur'`): when a field's error appears: after the field is left once (`'blur'`), as you type (`'input'`), or on submit (`'submit'`).
  - **`computed`** {since=0.38.0}: values computed from the others, by path: `{ total: (v) => v.qty * v.price }`. Each is put at its path in what the schema checks and `submit` gets, computed from the values as the schema sees them. The state isn't written, so nothing types into it and `dirty` and `changed()` ignore it. Its error, the schema's or the server's, shows in a `[data-cl-message="total"]` element. A native post doesn't send it: give it a hidden input if the server needs it.
  - **`messages`**: messages for native constraints, by path (`'customer.email'`) or by constraint (`valueMissing`, `typeMismatch`, …); `schema` for a [schema that failed](#the-form-couldnt-be-checked), `step` for a [step check](#step-checks) that failed. See [Rules](#rules).
  - **`rules`** {since=0.38.0}: a field's rules, by path: `[message, test]` pairs, `test(value, values)` true when the value keeps it. The first it fails is the field's error, after its native constraint's; [`checklist(path)`](#returns) lists them all. See [Rules](#rules).
  - **`steps`**: remote checks by step id, `(values, { signal }) => errors`, sync or async: run when `next()` leaves that step (once its fields are valid) and once per step on submit, never per keystroke. Errors by path land like the server's; a move to another step aborts the check through `signal`; one that throws keeps the step, with a form-level error. See [Checking a step on the server](/guide/multistep-forms#checking-a-step-on-the-server).
  - **`submit(values, parsed)`**: called with the values once everything is valid, and `parsed` {since=0.35.0}: the schema's output for them, what its `.trim()`, coercions and defaults made of them, typed as the schema's output (without a schema, the values again). Send `parsed` when the server should get clean data. It may return `{ errors }` from the server, by path; they show on their fields. Without it, a valid form is submitted as usual: to its `action`, with its `method` and the button that sent it.

### Returns

A `Form<T>`:

- **Errors:**
  - **`error(path)`**: the message shown for a field now, or `''`.
  - **`issues(path)`** {since=0.32.0}: every message shown for a field now: all the schema's issues for it (`['At least 8 characters.', 'A digit.']`), a server error alone (it replaces them), or its native message; `[]` when none is shown. `error(path)` is the first.
  - **`checklist(path)`** {since=0.38.0}: every one of a field's [`rules`](#parameters), `{ message, met }` (see [Check](#check)), live as its value changes, shown or not: a requirements list. `[]` for a field with none. On the server it's the rules against the starting values, so the list renders without JavaScript.
  - **`errors`**: every error being shown, in document order (see [FormError](#formerror)), for a summary.
  - **`valid`**: no errors at all, shown or not.
  - **`pending`**: an async schema check or a [step check](#form) is running.
  - **`setErrors(errors)`**: server errors by path. Each shows until that field's value changes.
- **Fields:**
  - **`touched(path)`**: the field has been left at least once.
  - **`changed(path)`**: the field differs from its starting value.
  - **`dirty`** (since 0.17.0): any value differs from the start, compared by value through objects and arrays.
  - **`shown(path)`** (since 0.17.0): the field's error shows now, by `show` (or a step check, or after a submit).
  - **`focus(path)`**: focuses a field (the checked radio of a group, else the first).
  - **`reset(values?)`**: back to the starting values, with touched and errors cleared. With `values`, those become the values and the new starting point.
- **Steps** (multi-step forms):
  - **`step`**: the current step's id.
  - **`steps`**: every step, with `current`, `done` and its number of `errors`.
  - **`next()`**: checks the current step, then moves on (`true`), or stays and focuses the first error (`false`).
  - **`back()`**: the previous step, without checks.
  - **`go(id)`**: goes to a step by id.
  - Moving to a step focuses its `<legend>` or heading (made focusable with `tabindex="-1"`), so a screen reader says which step it is; a step without one focuses its first control.
- **Submitting:**
  - **`submit()`**: checks everything, then calls `options.submit`. It resolves `true` when it went through, or `false` and goes to the first error.
  - **`submitting`**: `submit()` is running (its checks, then `options.submit`).
  - **`submitted`** (since 0.37.0): a submit was tried, valid or not, since the form was made or last `reset()`. For a summary such as "fix the errors above" after the first attempt, without a flag of your own. On the server, `false`.

### Caveats

- **A field needs a binding** (`[(value)]` or `[(checked)]`) for the engine to find it. Its error shows in a `[data-cl-message]` element next to it, and the engine sets `aria-invalid` and `aria-describedby`.
- **No `novalidate` needed.** The engine sets it on the `<form>` when it connects, and runs the native constraints itself. Until then (and without JavaScript), the browser checks them as usual.
- **Submitting:** the engine cancels the form's submit event (its default, not its propagation: other listeners still hear it), checks everything, then calls `options.submit`. Without a `submit` option, a valid form is then submitted natively. It listens on the closest `<form>` around the `[engine]` element, or on that element itself when there's none.
- **On the server** the engine only renders: nothing is checked there.
- **One submit at a time.** A second `submit()` while one runs resolves `false`.

### Usage

**A form with server errors:**

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let signup = state({ name: '', email: '' })
  const f = form(signup, {
    submit: async (values) => {
      const res = await fetch('/api/signup', { method: 'POST', body: JSON.stringify(values) })
      if (!res.ok) return { errors: await res.json() } // { "email": "Already registered" }
    },
  })
</script>

<form [engine]="f">
  <div data-cl-field><label>Name <input required [(value)]="signup.name"></label> <small data-cl-message></small></div>
  <div data-cl-field><label>Email <input type="email" required [(value)]="signup.email"></label> <small data-cl-message></small></div>
  <button>Sign up</button>
</form>
```

**With a schema:**

```ts
import { z } from 'zod'
const f = form(signup, { schema: z.object({ name: z.string().min(2), email: z.string().email() }) })
```

**Without `submit`:** a valid form is sent as usual, to its `action`. Leave the field empty and press Search: the engine shows the error. Type something: the page loads with `?q=` in its address.

<native-search />

## Attributes

What the engine reads in the form's markup, and what it sets:

| Attribute | On | What it does |
|---|---|---|
| `data-cl-message` | an element near a field | where the field's error shows: the first one in the nearest container around the field (`<label>`, `[data-cl-field]`, `<fieldset>`, an island) that holds no other field |
| `data-cl-message="form"` | an element in the form | where errors no field shows go, joined: a rule on the whole object ("give a or b"), a parent path (`lines`), a server error for a path with no field, or the notice when the schema itself fails. Shown after a submit (errors a `steps` check returns show as soon as it does), announced (`role="alert"`), and focused when a submit finds no field with an error, or a `steps` check returns (or throws) an error for no field. With a message in each step, it's the shown step's that takes focus, or the step holding the only one opens. Without one, such an error still blocks the submit and lists in `errors`, but shows nowhere |
| `data-cl-message="path"` {since=0.38.0} | an element in the form, beside what shows a [`computed`](#parameters) value | where the error for that path shows (a computed total's, or any path no field has), instead of `data-cl-message="form"`; shown after a submit, announced (`role="alert"`), and focused when it's the only error |
| `data-cl-field` | an element around a field | a container for the field and its message, when a `<label>` isn't one |
| `data-cl-step` | a section, with an `id` | one step of a multistep form; the `id` is its name in the URL hash and in `go(id)` |
| `data-cl-steps` | the form (set by the engine) | the form has steps, for CSS that hides the others before the engine connects |
| `data-cl-current` | the shown step (set by the engine) | the step being shown; the others get `hidden` |
| `aria-invalid`, `aria-describedby` | a field (set by the engine) | the field has an error, and which element says it |
| `data-cl-summary` | an element in the form (with `hidden` until it's needed) | a failed submit fills it with a link to each field's error, as they are then, shows it and focuses it instead of the first field; a link focuses its field. A submit with no errors hides it again |
| `aria-busy`, `aria-disabled` | the form, its submit buttons (set by the engine) | `"true"` while a submit runs, `"false"` after |
| `data-cl-live` | one per page (made by the engine) | a hidden `role="status"` region: an error that shows when a field is left is said there once, politely, so a screen reader hears it without going back to the field. Typing in the field again says nothing new, and leaving it with the same error doesn't repeat it |
| `novalidate` | the form (set by the engine) | the engine checks the native constraints itself |

The current step is also in the URL hash (`#plan`): Back and Forward move between steps, and a reload stays on the step. When Back or Forward hides the step holding focus (or focus was on no element), the step it lands on is focused as `go()` does; focus elsewhere on the page stays.

## Rules

Where a field's error comes from. Each field has one error at a time: the [server's](#server-errors) (or a [step check's](#step-checks)) wins, then the [schema's](#schema), then the [native constraint's](#native-constraints), then the field's own [`rules`](#field-rules)'.

| Rule | Message key | Runs | Without JavaScript | Error goes |
|---|---|---|---|---|
| Native constraints | the path, or the `ValidityState` key | on every input, leaving a field, `next()`, submit | yes, by the browser | when the value is valid |
| Schema | none (its own messages) | 300 ms after input, on leaving a field, `next()`, submit | no | on the next check that passes |
| Field rules | none (each rule's message) | on every change of the values | no | when the value keeps every rule |
| Server errors | none (the server's messages) | when set (`submit` or `setErrors`) | no | when that path's value changes, or `reset()` |
| Step checks | `step` (when one fails) | `next()` leaving its step, submit | no | like server errors |
| Schema failure | `schema` | when the schema throws or rejects | no | on the next check that passes |

Native and schema errors show by [`show`](#parameters) (or after `next()` checks their step, or a submit). Server errors and step checks' errors show at once.

### Native constraints

The field's own attributes, checked through its `ValidityState`. The message is the browser's own (in the visitor's language) unless `messages` has one: by the field's path first, whatever the constraint, then by the constraint's key.

| `ValidityState` key | Set by |
|---|---|
| `valueMissing` | `required` |
| `typeMismatch` | `type="email"`, `type="url"` |
| `patternMismatch` | `pattern` |
| `tooLong` | `maxlength` |
| `tooShort` | `minlength` |
| `rangeUnderflow` | `min` |
| `rangeOverflow` | `max` |
| `stepMismatch` | `step` |
| `badInput` | a value the browser can't read, such as letters in `type="number"` |

When several are set, the first in this order names the message. `tooShort` and `tooLong` are set only after the visitor edits the field: a value written by code doesn't trigger them.

```ts
form(signup, { messages: { valueMissing: 'Required.', 'customer.email': 'Enter your email.' } })
```

### Field rules {since=0.38.0}

The [`rules`](#parameters) option: per field, a list of `[message, test]`, checked in order on every change of the values; the first one the value fails is the field's error. Unlike a schema, every rule's state is known, met or not, so [`checklist(path)`](#returns) can list them: "At least 8 characters", "One number", each ticked as it's met ([Requirement lists](/guide/form-validation#requirement-lists)).

```ts
form(account, { rules: { password: [['At least 8 characters', (v) => v.length >= 8], ['Not your username', (v, all) => v !== all.username]] } })
```

### Schema

The [`schema`](#parameters) option: a [Standard Schema](#standardschema) run on the whole object. Each issue lands on the field of its path (`['customer', 'email']` is `customer.email`); the first issue for a path wins. An issue on a path no field shows, or with no path, still makes the form invalid and is listed in [`errors`](#formerror) after a submit. An async schema sets `pending` while it runs, and the latest check wins. Its messages are its own: `messages` doesn't change them.

```ts
form(signup, { schema: z.object({ name: z.string().min(2, 'At least 2 letters.') }) })
```

**A rule across fields** (a password and its confirmation) goes in the schema, on the whole object, with the path of the field that should show it. It runs again whenever either field changes, and shows on that field by [`show`](#parameters):

```ts
const schema = z.object({ password: z.string(), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Passwords differ.', path: ['confirm'] })
```

Without a `path` the issue belongs to no field: it shows after a submit, in the form's [`data-cl-message="form"`](#attributes) element, and in `errors` with `path: ''`.

### Server errors

Errors by path, from `options.submit`'s `{ errors }` or `setErrors(errors)`. `setErrors` replaces the server errors set before. Each shows at once and stays until the value at its path changes (or `reset()`). An error `submit` returns for a value changed while the server answered is dropped. The engine also sets it as the field's custom validity, so `:invalid` matches.

```ts
f.setErrors({ email: 'Already registered.' })
```

### Step checks

The [`steps`](#parameters) option: `(values, { signal }) => errors` by step id, sync or async. It runs when `next()` leaves its step, once that step's fields have no errors, and for every step at once on submit, once the form has no other errors. Its errors land like the server's. A move to another step aborts it through `signal`; if a value changes while it runs, it runs again. One that throws or rejects keeps the visitor where they are, with a path-less error: `messages.step`, or "This step couldn't be checked. Try again.". The next `next()` or submit clears it and tries again.

```ts
form(signup, { steps: { account: async (v, { signal }) => (await taken(v.username, signal)) ? { username: 'Taken.' } : undefined } })
```

### The form couldn't be checked

When the schema throws or an async schema rejects, the engine keeps the schema's last issues and adds a path-less error: `messages.schema`, or "The form couldn't be checked. Try again.". The form is invalid, so nothing is submitted, until a later check passes. It shows after a submit, in `errors` and `error('')`.

```ts
form(signup, { schema, messages: { schema: 'We could not check the form. Try again.' } })
```

### The form couldn't be sent {since=0.44.0}

When `submit` throws or rejects (offline, a 500), the error goes to the console and the form shows a path-less error: `messages.submit`, or "The form couldn't be sent. Try again.". `submit()` resolves `false`, and the visitor can send again.

```ts
form(signup, { submit: send, messages: { submit: 'We could not send the form. Check your connection and try again.' } })
```

## Testing a form

```ts
import { mountForm } from 'clarusjs/forms/testing'
mountForm<T>(html: string, values: Signal<T> | T, options?: FormOptions<T>): MountedForm<T>
```

New in 0.37.0. For unit tests in a DOM (in Vitest, `// @vitest-environment happy-dom`): it mounts `html` in `document.body`, makes a `form()` over `values` with `options` and connects it to the first `<form>` in it (else to all of it). Its fields follow the values, as bound fields do: the values given, a `reset()` and writes from code show in them. Nothing a browser loads imports it. It returns a `MountedForm<T>`:

| Member | What |
|---|---|
| `form`, `values`, `root` | the engine, the values (a signal) and the element the HTML is in |
| `field(path)` | the first field with that `data-cl-path`; throws when there's none. Paths match as written on each field, not composed from nested ones |
| `type(path, value)` | what `[(value)]` does: sets the field (a boolean checks a checkbox; a radio group's option with that value is checked), writes the value at `path` (a number for a number or range input, as the compiled binding writes it; the text when it isn't one), fires `input` |
| `leave(path)` | fires `focusout`: the field's error shows by the `show` rule, and the schema checks |
| `submit()` | the engine's `submit()` |
| `flush()` | waits a task, for the refresh and checks a change set off. The schema's 300 ms pause after typing isn't waited for (a field already showing an error is checked at once): leave the field, submit, or use fake timers |
| `dispose()` | disconnects the engine and removes the HTML |

```ts
// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { mountForm } from 'clarusjs/forms/testing'

test('the email is required', async () => {
  const m = mountForm('<form><div data-cl-field><input required data-cl-path="email"> <small data-cl-message></small></div></form>', { email: '' })
  m.leave('email')
  expect(m.form.error('email')).not.toBe('')
  m.type('email', 'a@b.c')
  await m.flush()
  expect(m.form.error('email')).toBe('')
})
```

## Types

### FormOptions

`form()`'s options: a schema, when errors show, messages, and the submit callback. Each is described under [`form()`](#form) above.

### FormError

```ts
type FormError<T> = { path: Path<T>; message: string; id: string; step: string | null }
```

An error being shown: its field's path, the message, the id of its message element (the field's own id when it has no message element; `''` for an error no field shows) and its step.

In a summary, each link focuses its field with [`focus(path)`](#returns), which also opens the field's step; the `href` is only the fallback target:

```tscl
<ul>@for (e of f.errors; track e.path) { <li><a [href]="'#' + e.id" (click.prevent)="f.focus(e.path)">{{ e.message }}</a></li> }</ul>
```

### Check {since=0.38.0}

```ts
type Check = { message: string; met: boolean }
```

A field's rule and whether its value keeps it now, as [`checklist(path)`](#returns) lists them.

### Path

```ts
type Path<T>
```

The dotted paths of a form's values, typed from `T`: `'customer.email'`, `'lines.0.item'`. For values typed `any`, any string.

### StandardSchema

```ts
type StandardSchema<T>
```

A [Standard Schema](https://standardschema.dev): Zod, Valibot, ArkType and others implement it. clarusjs declares the type itself, so it doesn't depend on any of them.
