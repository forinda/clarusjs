---
title: "Form validation"
group: "Interactivity"
order: 8
description: "clarusjs/forms: errors on their fields from native constraints, a Standard Schema and the server; multi-step forms in the URL hash; submit goes to the errors."
---

# Form validation

<p class="td-lead">The forms engine, <code>clarusjs/forms</code>, validates a form and puts each error on its field, with nothing to wire per field. Multi-step forms keep their step in the URL, and a failed submit takes the user to the first error.</p>

It's headless: the engine finds fields, decides errors and moves focus; how fields, messages and steps look is your template and your CSS.

## A form with the engine

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let signup = state({ name: '', email: '' })
  const f = form(signup)
</script>

<form method="post" action="/api/signup" [engine]="f">
  <div data-cl-field><label for="name">Name</label> <input id="name" name="name" required [(value)]="signup.name"> <small data-cl-message></small></div>
  <div data-cl-field><label for="email">Email</label> <input id="email" name="email" type="email" required [(value)]="signup.email"> <small data-cl-message></small></div>
  <button>Send</button>
</form>
```

- **`form(values)`** takes the form's state: a component's `state()`, or a store's (see [Shared stores](./stores.md)).
- **`[engine]="f"`** connects it to the `<form>` around that element (the element itself here).
- **Each field finds its own error** by the path it's bound to (`signup.email` is `email`): no path is written twice. Its message goes into the `[data-cl-message]` element of the nearest container around the field that has one (an element marked `data-cl-field`, a `label`, a `fieldset`), and the field gets `aria-invalid` and `aria-describedby` pointing at it. Put the message beside the label rather than inside it: inside, it would be read as part of the field's name.
- **Without JavaScript** it's a plain form: the browser checks `required` and `type="email"` itself, and it posts the fields that have a `name` to its `action`. A bound field is named by its path when it has no `name` of its own (`[(value)]="signup.email"` posts as `email`); a password, a radio and a field whose path comes from a parent aren't, so name those yourself (see [Forms without JavaScript](/guide/forms-without-js)). With JavaScript and no `submit` option, a valid form posts the same way. See [Forms without JavaScript](/guide/forms-without-js).

## Where errors come from

1. **The fields' own constraints:** `required`, `type`, `min`/`max`, `minlength`, `pattern`. The message is the browser's own, in the visitor's language, unless you give one: `form(values, { messages: { valueMissing: 'Required.', 'email': 'Enter your email.' } })` (by constraint, or by path). A `pattern` deserves its own: the browser's "Please match the requested format." doesn't say which format, so say how to fix it, by path: `messages: { 'address.postcode': 'Enter a postcode like SW1A 1AA.' }` (a path's message is used for every constraint that field fails).
2. **A [Standard Schema](https://standardschema.dev)** (Zod, Valibot, ArkType…) for the whole object: `form(values, { schema })`. Its issues land on their fields by path. It may be async (a username check against a server): the latest check wins, and `f.pending` is true meanwhile.
3. **The server:** errors returned from `submit`, or set with `f.setErrors({ email: 'Already registered.' })`. They show until that field's value changes.
4. **A field's rules** {since=0.38.0}: `form(values, { rules: { password: [['One number', (v) => /\d/.test(v)], …] } })`, each a message and a test of the value (and all the values). The first it fails is the field's error. See [Requirement lists](#requirement-lists).

When several apply to a field, the server's wins, then the schema's, then the constraint's, then the field's rules.

The schema lives where `form()` is called; for a form split into steps, see [where the schema lives](/guide/multistep-forms#where-the-schema-lives).

Give the message element its space even when it's empty, so a message appearing as a field is left doesn't move the buttons under the pointer: `[data-cl-message] { display: block; min-height: 1.4em } [data-cl-message][hidden] { visibility: hidden }`.

## Requirement lists {since=0.38.0}

A sign-up form often lists a password's requirements, each ticked as it's met. Write the rules once, in `rules`, and `f.checklist(path)` lists them, `{ message, met }` each, live as the value changes, shown or not; the first one unmet is the field's error. Link the list to the field with `aria-describedby`, and say each state in words, not colour alone. A schema reports only what fails, so it can't list what's met: keep a field's list in `rules`.

```tscl
<input type="password" aria-describedby="password-rules" [(value)]="account.password" />
<ul id="password-rules">
  @for (rule of f.checklist('password'); track rule.message) {
    <li [data-met]="rule.met ? '' : false">{{ rule.message }}: {{ rule.met ? 'done' : 'to do' }}</li>
  }
</ul>
```

<password-rules />

## When errors show

By default a field's error appears once the field has been left (`show: 'blur'`), and then updates as it's typed in, not on the first keystroke. `show: 'input'` shows them while typing; `show: 'submit'` waits for the first submit. "Next" and submit show the errors they check regardless.

::: tip An error that appears on leaving can move the button under the pointer
Pressing a button below a field leaves the field first: its error appears, everything under it moves down a line, and the release lands somewhere else, so the click is lost. A stepped form's "Next" under its last field hits this most. Keep a line for each error so showing it moves nothing: with `@clarusjs/ui`, add `data-reserve-error` to the form (or a field). In your own styles, give the error a fixed place, or use `show: 'submit'` for that form.
:::

`f.touched(path)` (left once) and `f.changed(path)` (differs from the starting value) are there for your own styling. `f.dirty` is the whole form differing from its start, compared by value, so a field typed into and back is clean again: for an "unsaved changes" note, or a confirm before leaving.

A field that shows its own error (a component, a custom control) asks `f.shown(path)`: whether that field's error shows now, by the same rule. `f.error(path)` already returns `''` until then; `shown` is for the field's other states, such as a red border only once the error is shown.

## Steps

Mark each step with `data-cl-step` and an `id`, and move with `f.next()` and `f.back()`:

```tscl
<form method="post" action="/api/signup" [engine]="f">
  <fieldset id="details" data-cl-step> …fields… <button type="button" (click)="f.next()">Next</button></fieldset>
  <fieldset id="plan" data-cl-step> …fields… <button type="button" (click)="f.back()">Back</button> <button>Send</button></fieldset>
</form>
```

- **One step shows at a time,** and the current one is in the URL hash (`#plan`): Back and Forward move between steps, and a reload stays on one. Other hashes, like a heading's, leave the form alone.
- **"Next" checks only the current step.** With an error it stays and focuses it; "Back" never checks.
- **`f.steps`** lists `{ id, current, done, errors }` for a step list, as in the demo below.
- **Steps can be separate islands** inside one `<form>`, with the form in a store: each step puts `[engine]` on its section, and they all share the one form.
- **Without JavaScript** every step shows, as one long form. Before the island attaches every step shows briefly too; to avoid that, hide the other steps with CSS: `[data-cl-steps] [data-cl-step]:not([data-cl-current]) { display: none; }`.

## Computed values {since=0.38.0}

A value worked out from the others, such as an order's total, can be the form's too: give it to `computed`, by path. It's put in what the schema checks and `submit` gets, so a rule on it ("keep the total under the limit") is an ordinary schema rule, and its error shows in a `[data-cl-message="total"]` element beside whatever shows the value.

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let basket = state({ pens: 2, pads: 1 })
  const totalOf = (v) => v.pens * 3 + v.pads * 8
  const f = form(basket, { computed: { total: totalOf }, schema: basketSchema, submit: (values) => send(values) })
</script>

<form method="post" action="/api/orders" [engine]="f">
  …
  <p>Total: <output>${{ totalOf(basket) }}</output> <small data-cl-message="total"></small></p>
  <input type="hidden" name="total" [value]="totalOf(basket)">
</form>
```

<computed-total-demo />

- **It's read only.** The state isn't written, so nothing types into it, and `f.dirty` and `f.changed()` ignore it. Each value is computed from the values as the schema sees them (with `typed: true`, an empty field is `undefined` there).
- **Its error shows after a submit,** like other errors with no field: announced, and focused when it's the only one. A server error for the path lands there too. Without a `[data-cl-message="total"]` element, it goes to `data-cl-message="form"`.
- **A native post doesn't send it,** since an `<output>` isn't sent with a form: give it a hidden input, as above, if the server needs it. The server works it out again anyway: what a browser sends is never trusted.

## Submit

Submit checks everything. With errors it goes to the step holding the first one and focuses that field; `f.errors` lists every error (`{ path, message, id, step }`) for a summary, where each link can call `f.focus(path)`:

```tscl
@if (f.errors.length) {
  <div class="summary">
    @for (e of f.errors; track e.path) {
      <a [href]="'#' + e.id" (click.prevent)="f.focus(e.path)">{{ e.message }}</a>
    }
  </div>
}
```

Show the summary after a submit attempt (`(submit)="tried = true"` on the form, then `@if (tried && f.errors.length)`), not as fields are left: a summary appearing above the form moves the buttons under the pointer. The summary isn't announced on its own: the focused field reads its message. For an error with no field to focus (a rule on the whole object), keep a `<p data-cl-message="form"></p>` inside the form: it's announced and takes focus.

The summary isn't `role="alert"`: focus moves to the first field, which reads its own message, and an alert would talk over it, then read the whole remaining list again each time an error is fixed.

Without errors it calls your `submit(values)`; without a `submit` option, it posts the form to its `action`, as the browser would. Server errors it returns, `{ errors: { email: '…' } }`, land on their fields the same way. One submit runs at a time (`f.submitting`), so the submit button needn't be disabled while it runs, and shouldn't be: a disabled button loses focus, which drops to the page. Show the progress in its text instead (`{{ f.submitting ? 'Saving…' : 'Save' }}`).

## Editing existing data

To edit a record, start the form from it. From a page's `.load.ts`, pass the island only the fields the form edits (`{ name: user.name, email: user.email }`, not the whole row): an island's inputs are written into the page, where anyone can read them, so a row's other fields (a password hash, a role) would go with it. Start the state from a copy (inputs are read-only):

```tscl
<script lang="ts">
  import { form } from 'clarusjs/forms'
  const { user } = defProps<{ user: { name: string; email: string } }>()
  let edit = state({ ...user })
  const f = form(edit)
</script>
```

`f.changed(path)` then compares with the record, and `f.reset()` goes back to it. When the record arrives later (fetched in the browser) or is saved and reloaded, `f.reset(record)` sets it as the values and the new starting point, with touched and errors cleared.

Saving it with the page showing the new values at once, and going back if the save fails, is a recipe: [Editing a profile: save, or roll back](/guide/fetching-recipes#editing-a-profile-save-or-roll-back).

## Type checking

`clarusjs check` (and the editor) checks the paths you give the form: `f.error('customer.emial')` is an error that lists the paths there are. `[engine]` must be given a form.

## Try it

Try "Next" with empty fields, the username `admin` (taken), the email `taken@example.com` (the pretend server says it's registered), and "Create account" from the last step with something missing.

<signup-steps />
