---
title: "Multistep forms"
group: "Interactivity"
order: 8
description: "One form over several steps with clarusjs/forms: steps in the URL, Next and Back that check, a review before submit, errors that take you to their step, and what screen readers hear."
---

# Multistep forms

<p class="lead">A long form, a step at a time. It's still one form and one piece of state: the <a href="/guide/form-validation">forms engine</a> shows a step at a time, checks each before moving on, and takes you to the step holding an error.</p>

<signupSteps />

Try it: press Next with the fields empty, fill them in, go back with the browser's Back button, reload on the second step, and send from the last one with something missing.

## Steps

A step is a section of the form marked `data-cl-step`, with an `id`. Make each a `<fieldset>` with a `<legend>` naming it: the legend is the step's name for screen readers, and the engine focuses it when the step shows.

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let signup = state({ name: '', email: '', plan: '' })
  const f = form(signup, { submit: (values) => send(values) })
</script>

<form [engine]="f">
  <fieldset id="details" data-cl-step>
    <legend>Step 1 of 2: Your details</legend>
    <label>Name <input required [(value)]="signup.name"> <small data-cl-message></small></label>
    <label>Email <input type="email" required [(value)]="signup.email"> <small data-cl-message></small></label>
    <button type="button" (click)="f.next()">Next</button>
  </fieldset>
  <fieldset id="plan" data-cl-step>
    <legend>Step 2 of 2: Your plan</legend>
    <label>Plan <select required [(value)]="signup.plan">…</select> <small data-cl-message></small></label>
    <button type="button" (click)="f.back()">Back</button>
    <button>Sign up</button>
  </fieldset>
</form>
```

- **One step shows at a time.** The engine marks the form `data-cl-steps`, the shown step `data-cl-current`, and the others `hidden`.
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
- **The URL hash** follows the step (`#plan`), so the browser's Back and Forward move between steps, and a reload stays on the one you were on. Another hash on the page, like a heading's, leaves the form alone.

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

Submit checks every step, not only the last one. With an error anywhere, it goes to the step holding the first one and focuses that field. `f.errors` lists every error shown (`{ path, message, id, step }`), for a summary above the form:

```tscl
@if (tried && f.errors.length) {
  <div role="alert">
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
  <legend>Your details</legend>
  <label>Name <input required [(value)]="values.name"> <small data-cl-message></small></label>
  <button type="button" (click)="f.next()">Next</button>
</fieldset>
```

Each step connects the closest `<form>` around it (one form in the page holds them all), so Next, the hash and submit work across islands.

## Accessibility

- **The step's name:** a `<legend>` (or a heading) for each step. When a step shows, the engine focuses it (making it focusable with `tabindex="-1"` if it isn't), so a screen reader says which step it is ("Step 2 of 2: Your plan"). A step without one focuses its first control.
- **Where you are:** `aria-current="step"` on the step list's current item. Put the step's number in its legend ("Step 2 of 3") for those who don't see the list.
- **Errors:** each field gets `aria-invalid` and `aria-describedby` pointing to its message. The summary is `role="alert"`, read as it appears.
- **Focus after a failed Next or submit** goes to the first field with an error, on its step.

See the [forms reference](/reference/forms#attributes) for every attribute the engine reads and sets.
