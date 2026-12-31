---
title: "Multistep forms"
group: "Interactivity"
order: 8
description: "One form over several steps with clarusjs/forms: steps in the URL, Next and Back that check, a review before submit, and errors that take you to their step."
---

# Multistep forms

<p class="td-lead">A long form, a step at a time. It's still one form and one piece of state: the <a href="/guide/form-validation">forms engine</a> shows a step at a time, checks each before moving on, and takes you to the step holding an error.</p>

<signup-steps />

Try it: press Next with the fields empty, fill them in, go back with the browser's Back button, reload on the second step, and send from the last one with something missing.

## Steps

A step is a section of the form marked `data-cl-step`, with an `id`. Make each a `<fieldset>` with a `<legend>` naming it: the legend is the step's name for screen readers, and the engine focuses it when the step shows, the browser's Back and Forward included.

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let signup = state({ name: '', email: '', plan: '' })
  const f = form(signup, { submit: (values) => send(values) })
</script>

<form method="post" action="/api/signup" [engine]="f">
  <fieldset id="details" data-cl-step>
    <legend>Step 1 of 2: Your details</legend>
    <div data-cl-field><label>Name <input name="name" required [(value)]="signup.name"></label> <small data-cl-message></small></div>
    <div data-cl-field><label>Email <input name="email" type="email" required [(value)]="signup.email"></label> <small data-cl-message></small></div>
    <button type="button" (click)="f.next()">Next</button>
  </fieldset>
  <fieldset id="plan" data-cl-step>
    <legend>Step 2 of 2: Your plan</legend>
    <div data-cl-field><label>Plan <select name="plan" required [(value)]="signup.plan">…</select></label> <small data-cl-message></small></div>
    <button type="button" (click)="f.back()">Back</button>
    <button>Sign up</button>
  </fieldset>
</form>
```

- **One step shows at a time.** The engine marks the form `data-cl-steps`, the shown step `data-cl-current`, and the others `hidden`.
- **A hidden step stays hidden under your own styles.** A `display` rule beats the browser's `[hidden] { display: none }`, so `fieldset { display: grid }` would show every step at once. The engine adds `[data-cl-step][hidden] { display: none !important }` to the page, so an ordinary rule needs no scoping {since=0.45.1}. Your own `!important` can still win (`#checkout fieldset { display: grid !important }` is more specific), so scope that one with `:not([hidden])`.
- **The `id` is the step's name** in the URL hash (`#plan`) and in `f.go('plan')`, so make it unique on the page.
- **Only the last step's button submits.** The others are `type="button"` with `(click)="f.next()"`. Enter in a field of an earlier step means Next too: the engine checks that step and moves on, and never sends the whole form, or shows a later step's errors, from there.

### Before JavaScript, and without it

The engine hides the other steps once it connects. Before that, the server's HTML shows every step, so hide them with CSS too, keyed on what the engine sets:

```css
[data-cl-steps] [data-cl-step]:not([data-cl-current]) {
  display: none;
}
```

Without JavaScript, nothing sets `data-cl-steps`, and the form is one long form that posts as usual. Give it an `action` and the fields `name`s so it works that way too: with no `submit` option, a valid form the engine checked is also posted to its `action`.

## Moving between steps

- **`f.next()`** checks the current step only. With an error it stays, shows the step's errors and focuses the first; otherwise it moves on.
- **`f.back()`** goes to the previous step without checking: going back to change something never stops you.
- **`f.go(id)`** goes to a step by its `id`, unchecked, for a step list or a review's Edit links.
- **The URL hash** follows the step (`#plan`), so the browser's Back and Forward move between steps, and a reload stays on the one you were on. Values the page doesn't keep are lost on a reload, though: when a step before the one in the hash isn't valid (as after a reload, or a link to `#plan` in a new tab), the form opens that step instead and replaces the hash {since=0.41.0}. Another hash on the page, like a heading's, leaves the form alone.

### A step list

`f.steps` lists every step as `{ id, current, done, errors }`: `done` once it was left with Next and has no errors, `errors` the number shown in it. Mark the current one with `aria-current="step"`:

```tscl
<ol class="steps">
  @for (s of f.steps; track s.id) {
    <li [aria-current]="s.current ? 'step' : false">
      <button type="button" (click)="f.go(s.id)">{{ titles[s.id] }}</button>
      @if (s.errors) { <span>({{ s.errors }} to fix)</span> }
    </li>
  }
</ol>
```

## A step you skip {since=0.38.0}

A branch the visitor may not take, like company details for business accounts only, is a step that's `disabled` when it doesn't apply:

```tscl
<fieldset id="company" data-cl-step [disabled]="account.kind !== 'business'">
  <legend>Company</legend>
  <label>Name <input required [(value)]="account.company" /></label>
</fieldset>
```

- **It's no step while disabled:** it isn't in `f.steps`, Next, Back, the hash, `f.go()` and `f.focus()` pass over it, and it stays hidden. Disabled while it's the current step, it hands over to the next step (else the one before).
- **Its fields don't block submit:** the browser leaves a disabled fieldset's controls out of validation and out of the posted data, and the engine leaves out their errors, a step check's too.
- **The schema checks what the post sends:** the values without the skipped step's fields, as the endpoint's schema sees them, so `submit`'s second argument is the schema's output for them. Make those fields optional in the schema (or say the branch in it, a discriminated union): a schema that still needs one blocks submit, with its message as the form's.
- **What was typed in it stays.** Enabled again, it's a step once more, with its values.

Tick and untick the business account below: Next takes you past the company step, or to it.

<skip-step-demo />

## A review step

The last step can show what was entered before it's sent, each part with a way back to its step. The values are the form's state, so the review reads them directly:

```tscl
<fieldset id="confirm" data-cl-step>
  <legend>Check and send</legend>
  <dl>
    <dt>Name</dt> <dd>{{ signup.name }}</dd>
    <dd><button type="button" (click)="f.go('details')">Edit</button></dd>
  </dl>
  <button>Sign up</button>
</fieldset>
```

The demo above does this on its Confirm step.

## Submitting

Submit checks every step, not only the last one. With an error anywhere, it goes to the step holding the first one and focuses that field. An error with no field (a rule on the whole list, such as `addresses`) goes to the form's `[data-cl-message="form"]` element, announced and focused, so keep one inside the form. `f.errors` lists every error shown (`{ path, message, id, step }`), for a summary above the form:

```tscl
@if (tried && f.errors.length) {
  <div class="summary">
    <p>Fix these:</p>
    <ul>
      @for (e of f.errors; track e.path) {
        <li><a [href]="'#' + e.id" (click.prevent)="f.focus(e.path)">{{ e.message }}</a></li>
      }
    </ul>
  </div>
}
```

`f.focus(path)` opens the step holding the field and focuses it. Show the summary after a submit (`(submit)="tried = true"` on the form): shown from the start, it changes as fields are left, which moves the buttons under the pointer.

**Errors from the server** land the same way: `submit` returns `{ errors }` by path, and they go on their fields, in the summary, and take the user to their step. `f.setErrors(errors)` does the same from anywhere else. In the demo, sign up as `taken@example.com` to see one.

## Steps as components

A long form reads better as a component per step. Write `id` and `data-cl-step` on the component's tag: they land on its root element, which becomes the step, so the parent decides what its steps are and names them, and one component can be a step in one form and a plain section in another. (A spread `[...]` can't carry `data-cl-step`: only what's written on the tag counts.) Bind its part of the values with `[(value)]`, and declare that part in the component with `defModel()`. The state and the engine stay in the parent, so it's still one form.

```tscl
{{-- apply-form.tscl --}}
<script lang="ts">
  import { form } from 'clarusjs/forms'
  import { applicationSchema, emptyApplication } from '~/application.ts'
  let application = state(emptyApplication())
  const f = form(application, { schema: applicationSchema, submit: (values) => send(values) })
</script>

<form method="post" action="/api/applications" [engine]="f">
  <apply-applicant id="apply-applicant" data-cl-step [(value)]="application.applicant" />
  <apply-addresses id="apply-addresses" data-cl-step [(value)]="application.addresses" />
  <fieldset id="apply-review" data-cl-step>…</fieldset>
</form>
```

```tscl
{{-- apply-applicant.tscl --}}
<script lang="ts">
  let value = defModel<{ name: string; email: string }>()
</script>

<fieldset>
  <legend>Step 1 of 3: About you</legend>
  <div data-cl-field><label>Full name <input required [(value)]="value.name"></label> <small data-cl-message></small></div>
  <div data-cl-field><label>Email <input type="email" required [(value)]="value.email"></label> <small data-cl-message></small></div>
</fieldset>
```

The parent's binding gives each field its whole path: the name is `applicant.name`, the second address's city `addresses.1.city`. A schema, server errors and the error summary all use those paths.

A step can hold a list. The addresses step keeps one to five addresses, and exactly one is the default. Its rules are plain functions that assign the model, and a row's fields bind by index (`[(value)]="value[$index].street"`):

```tscl
{{-- apply-addresses.tscl --}}
<script lang="ts">
  import { MAX_ADDRESSES, newAddress, type Address } from '~/application.ts'
  let value = defModel<Address[]>()
  function add() {
    if (value.length < MAX_ADDRESSES) value = [...value, newAddress(Math.max(0, ...value.map((a) => a.id)) + 1)]
  }
  function remove(id: number) {
    if (value.length <= 1) return // at least one
    const rest = value.filter((a) => a.id !== id)
    value = rest.some((a) => a.main) ? rest : rest.map((a, i) => ({ ...a, main: i === 0 }))
  }
  function makeDefault(id: number) {
    value = value.map((a) => ({ ...a, main: a.id === id }))
  }
</script>

<fieldset>
  <legend>Step 2 of 3: Your addresses</legend>
  @for (address of value; track address.id) {
    <fieldset>
      <legend>Address {{ $index + 1 }}{{ address.main ? ' (default)' : '' }}</legend>
      <div data-cl-field><label>Street <input required [(value)]="value[$index].street"></label> <small data-cl-message></small></div>
      …
      <label><input type="radio" name="default" [checked]="address.main" (change)="makeDefault(address.id)"> Default address</label>
      <button type="button" [disabled]="value.length <= 1" (click)="remove(address.id)">Remove</button>
    </fieldset>
  }
  <button type="button" [disabled]="value.length >= MAX_ADDRESSES" (click)="add()">Add an address</button>
</fieldset>
```

<apply-form />

Try it: add addresses up to five, remove them down to one, make the second one the default, then remove it.

A parent's `<style scoped>` doesn't reach inside its child components ([Styles](/guide/styles)). Steps that share a look import one stylesheet: `@import '../styles/steps-demo.css'`.

## Where the schema lives

`form()` takes the values and the schema, so the schema lives where `form()` is called, and nowhere else:

- **Steps as components, one island:** the parent that calls `form()` (`apply-form.tscl` above).
- **Steps in separate islands:** the store that calls `form()` (below).
- **A step component:** never. It binds its part with `[(value)]` and knows nothing of the rules.

Keep the schema in a plain module beside the type it checks (`src/application.ts` here), so the endpoint the form posts to imports the same rules: a post that skips the browser meets them too.

```ts
// src/application.ts: the type, its rules, and step 1's server check
export const applicationSchema = z.object({
  applicant: z.object({ name: z.string().min(2), email: z.email() }),
  addresses: z.array(address).min(1).max(5)
    .refine((list) => list.filter((a) => a.main).length === 1, 'Pick one default address.'),
})
export type Application = z.infer<typeof applicationSchema>
```

- **One schema for the whole object.** Its issue paths are the fields' paths (`applicant.email`, `addresses.1.postcode`), so each message lands on its field inside the step component that shows it.
- **Later steps wait.** `next()` stops only on the current step's issues; a later step's show once the visitor gets there, or on submit.
- **Rules no field holds** (an issue on `addresses` itself) have no field to show on: render them from `f.errors`, where their `id` is empty. The demo shows them under the buttons.
- **Field attributes stay.** `required` and `type="email"` work before JavaScript and give the browser's own messages; the schema adds what they can't say (a postcode's form, how many addresses).

The demo's schema is written by hand, so the docs site needs no schema library; with Zod it is the few lines above. Try `!!` as a postcode: the field is filled, so `required` passes, and the schema's message shows.

## Checking a step on the server

Some checks need your server: is this username taken, has this email applied already? Give the form a check for that step, by its id. It runs when Next leaves the step, once the step's own fields are valid, so an empty field never reaches the server. Submit runs it once more, because a value can change after its step was left. It never runs as the visitor types.

```ts
const f = form(signup, {
  steps: {
    account: async (values, { signal }) => {
      const r = await fetch(`/api/username?u=${encodeURIComponent(values.username)}`, { signal })
      return (await r.json()).taken ? { username: 'That username is taken.' } : undefined
    },
  },
  submit: (values) => send(values),
})
```

- **What it returns:** errors by path, or nothing when the step is fine. They land like the server's: on their fields, focused, in the summary, and gone once that field changes.
- **While it runs**, `f.pending` is true: `{{ f.pending ? 'Checking…' : 'Next' }}` on the button.
- **A newer move wins:** going back or to another step aborts it through `signal` (pass it to `fetch`), and a late answer is ignored.
- **When it fails** (the network, an error thrown), the visitor stays on the step with a form-level error, "This step couldn't be checked. Try again.", or your `messages.step`. The next Next tries again.

The application demo checks step 1 this way: enter `taken@example.com` as the email and press Next.

To check as the visitor types instead, put the rule in the [schema](/guide/form-validation#where-errors-come-from), which may be async.

## Steps in separate islands

The steps can be islands of their own, for a long form whose steps load as they're needed. Keep the form's state and its engine in a [store](/guide/stores), and connect each step's section with `[engine]`; they're all one form:

```ts [src/stores/signup.ts]
import { state } from 'clarusjs/runtime'
import { form } from 'clarusjs/forms'
export const signup = state({ name: '', email: '', plan: '' })
export const f = form(signup, { submit: (values) => send(values) })
```

```tscl
{{-- components/details-step.tscl --}}
<script>
  import { f, signup } from '../stores/signup.ts'
  let values = shared(signup)
</script>
<fieldset id="details" data-cl-step [engine]="f">
  <legend>Step 1 of 2: Your details</legend>
  <div data-cl-field><label>Name <input required [(value)]="values.name"></label> <small data-cl-message></small></div>
  <button type="button" (click)="f.next()">Next</button>
</fieldset>
```

Each step connects the closest `<form>` around it (one form in the page holds them all), so Next, the hash and submit work across islands.

Here each step is an island of its own, on one store. The `<form>` around them is a component without a script, so it ships nothing:

<booking-form />

## Accessibility

- **The step's name:** a `<legend>` (or a heading) for each step. When a step shows, the engine focuses it (making it focusable with `tabindex="-1"` if it isn't), so a screen reader says which step it is ("Step 2 of 2: Your plan"). A step without one focuses its first control.
- **Where you are:** `aria-current="step"` on the step list's current item. Put the step's number in its legend ("Step 2 of 3") for those who don't see the list.
- **Errors:** each field gets `aria-invalid` and `aria-describedby` pointing to its message. The summary is a plain list, not `role="alert"`: the focus move to the first field reads its message, and an alert would talk over it.
- **Focus after a failed Next or submit** goes to the first field with an error, on its step.

See the [forms reference](/reference/forms#attributes) for every attribute the engine reads and sets.
