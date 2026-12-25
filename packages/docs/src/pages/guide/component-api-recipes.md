---
title: "Component API recipes"
group: "Templates"
order: 15
description: "Whole components declaring their API in the script: a field with a model and events, documented props, typed context, TypeScript islands and plain JavaScript."
---

# Component API recipes

<p class="td-lead">Each recipe is a real component, its code read from this site's source as the page is built, and its result live below it. They use <a href="/reference/runtime#defprops"><code>defProps()</code></a>, <a href="/reference/runtime#defmodel"><code>defModel()</code></a>, <a href="/reference/runtime#defevents"><code>defEvents()</code></a> and <a href="/reference/runtime#defcontext"><code>defContext()</code></a> in a <code>&lt;script lang="ts"&gt;</code>; the last one shows the same in plain JavaScript.</p>

## Documented props: required, optional, defaulted

A badge with a label it can't do without, a count it may show, and a colour most callers leave alone. The JSDoc on each member is what people using the component see when they hover a prop or pick it from completion, so it says why, not only what.

<<< @/src/components/api-badge.tscl [api-badge.tscl]

<p class="api-row"><api-badge label="New" /> <api-badge label="Inbox" [count]="3" /> <api-badge label="Shipped" tone="success" /> <api-badge label="Failing" tone="danger" [count]="2" /></p>

- **Why the callback for defaults:** each render gets fresh values (a default list isn't shared between uses), and a default for a required prop, or a misspelt one, is an error.
- **Why it ships nothing:** its script only declares (types and `defProps()`), so the badge stays static, like one written with `@input`. A `defModel()`, `defEvents()` or any other code makes it an island.
- **Variants:** with `@input label: string` and a `/** … */` above each line, the same badge works without `lang="ts"`. An optional prop with no default (`count`) is `undefined` when left out; check for it as the template does.

## A form field: a model and events

A field the parent binds with `[(value)]`, that tells the parent whether the address was valid when the reader left it.

<<< @/src/components/api-email-field.tscl [api-email-field.tscl]

<<< @/src/components/api-email-demo.tscl [api-email-demo.tscl]

<api-email-demo />

- **`defModel()` names the binding:** `let value = defModel<string>(…)` is what a parent binds as `[(value)]`. Assigning to it in the field (`value = $event.target.value`) updates the parent's `email`.
- **`defEvents()` lists what it sends:** `emit('invalid', problem)` is type-checked against `{ invalid: string; valid: string }`. A misspelt name or a number instead of a string is an error.
- **Variants:** for a whole form, bind each field to a property (`[(value)]="form.email"`), or use [`clarusjs/forms`](/guide/form-validation) when rules and server errors are involved.

## A theme and a session through context

A section provides two things to everything inside it: its colour scheme, which islands may read, and the signed-in reader, which must not reach the page. The keys live in a `.ts` module both sides import, so a value of the wrong type is an error where it's provided.

<<< @/src/context-keys.ts [src/context-keys.ts]

<<< @/src/components/api-section.tscl [api-section.tscl]

<<< @/src/components/api-themed-note.tscl [api-themed-note.tscl]

<<< @/src/components/api-greeting.tscl [api-greeting.tscl]

<api-section theme="dark"><api-themed-note /><api-greeting /></api-section>

- **Provided on the server:** both `provide()` calls are in a `<script server>`, so the section is static and nothing of it is sent to the browser. A value written in an island's `<script>` would ship with the island's code, private key or not: a key only decides what may be written into the page's context.
- **Public or not is the key's choice:** `themeKey` is public, so an island could read it too (its value travels with the island's props). `sessionKey` isn't, so only components without a script read it, and only what they render (the name) is in the page. The token never is.
- **The readers ship nothing:** their scripts only declare, so they're static.
- **Variants:** for tabs or an accordion, the parent provides the open item and each item reads it ([below](#an-accordion-the-parent-provides-the-items-read)). Without a fallback, `defContext(key)` throws if nothing provides it, which suits a value a component can't work without.

## Updating context: the provider owns it

A section whose theme a reader can change. The value lives in the provider's state; the picker inside asks for a change with an event, and the note shows the current theme.

<<< @/src/components/api-theme-switch.tscl [api-theme-switch.tscl]

<<< @/src/components/api-theme-picker.tscl [api-theme-picker.tscl]

<api-theme-switch />

- **The provider writes, readers ask:** `provide(themeKey, theme)` hands children a getter, not a copy, so what the island renders reads the theme as it is now. A reader never assigns to a context; it sends an event (`pick`) and the provider sets its state.
- **Why not a setter in the context:** an island's context is sent in the page as a snapshot, and a function can't be.
- **Variants:** for islands that aren't inside the provider and must stay in sync as things change in the browser, use a [store](/guide/stores) (`shared()`) instead of context. Context is for values decided at render. See [updating context](/guide/context#updating-context).

## An accordion: the parent provides, the items read

An FAQ that opens the answer someone linked to. The accordion says which item is open, by name; each item reads that from context, so the page doesn't pass it to every item, and items can sit inside other markup.

<<< @/src/components/api-accordion.tscl [api-accordion.tscl]

<<< @/src/components/api-accordion-item.tscl [api-accordion-item.tscl]

<api-accordion open="ship">
  <api-accordion-item name="cost" title="What does it cost?">Nothing: it's MIT licensed.</api-accordion-item>
  <api-accordion-item name="ship" title="What does a page ship?">Only its islands' JavaScript; this accordion ships none.</api-accordion-item>
  <api-accordion-item name="node" title="Which Node does it need?">Node 22.12 or later.</api-accordion-item>
</api-accordion>

- **The server picks, the browser toggles:** `open` decides which `<details>` starts open, in the HTML. Opening and closing after that is the browser's own, so neither component needs a script that runs: both stay static.
- **Why a private key:** the items have no script that runs, so the value is never written into the page; a public key would only be needed for an island reading it.
- **Variants:** for tabs that switch in the browser, the tabs and their panels are one island that renders the panels itself (from a list prop), so they re-render with its state; content passed through a `<slot />` is the page's and doesn't follow an island's state. To keep only one item open, give the `<details>` the same `name` attribute (the browser closes the others).

## TypeScript in an island

A to-do list: its data typed once in a `.ts` module, state typed where inference can't tell, and a union with its values where another language would use an `enum`.

<<< @/src/recipe-types.ts [src/recipe-types.ts]

<<< @/src/components/api-todo.tscl [api-todo.tscl]

<api-todo />

- **`state<Todo[]>([])`:** an empty list could hold anything, so it says what. `state(0)` or `state('')` need no type: inference has it.
- **No `enum`:** an `enum` needs generated code, which a `<script lang="ts">` doesn't support. `FILTERS` (the values, `as const`) and `Filter` (the type, from them) do the same with types only.
- **Variants:** a helper used by several components goes in the `.ts` module with the types, typed there once.

## The same in plain JavaScript

A counter without `lang="ts"`: its inputs are `@input` lines, documented the same way, and its function is typed with JSDoc, which `clarusjs check` and your editor read like TypeScript.

<<< @/src/components/api-counter-js.tscl [api-counter-js.tscl]

<api-counter-js [start]="10" [step]="5" />

- **When to stay in JavaScript:** a component with little logic, or a project that doesn't type-check. Everything above works with directives and JSDoc; `lang="ts"` adds annotations, interfaces and generics in the script.
- **Variants:** `@typedef` (with `@property`) defines a shape in the script, and `/** @import { Todo } from '../recipe-types.ts' */` brings in a type, as in the [type checking](/guide/type-checking#scripts-without-lang-are-javascript) guide.

## Converting from directives

A component written with `@input`, `@model` and `@event`, moved to the script form. `clarusjs migrate` does it: it lists what it would change, and writes with `--write`.

```sh
npx clarusjs migrate src            # lists the files it would change
npx clarusjs migrate src --write    # changes them; then run clarusjs check
```

This site's text field, before:

```tscl
@input label: string
@input type: string = 'text'
@input placeholder: string = ''
@input error: string = ''
@input show: boolean = false
@model value: string = ''
@event blur

<script>
  let left = state(false)
</script>

<label><span>{{ label }}</span> <input [type]="type" [(value)]="value" (blur)="left = true; emit('blur')" /></label>
```

And after (the file as it is now, used by the [forms guide](/guide/forms)'s examples):

<<< @/src/components/text-field.tscl [text-field.tscl]

- **What it moves:** the `@input` lines become one `defProps<{…}>()` (their JSDoc and defaults kept, defaults in the callback), `@model` a `let … = defModel<T>()`, `@event` lines `defEvents<{…}>()`, and `@type`, `@interface` and `@import type` TypeScript in the script. A `{{-- --}}` comment above a declaration becomes its doc.
- **What it rewrites:** each read of an input becomes `props.name`, in the template and the script; a loop item, slot parameter or local with the same name is left alone.
- **What it leaves:** component and stylesheet `@import`s (they have no script form), `@context` (read it by name, or with `defContext(key)` once you add a typed key), and in an island, `@import { … }` of data (a script import would ship it to the browser). It says so for each file.
- **Then type the script:** a `<script>` that becomes `lang="ts"` may have parameters TypeScript can't infer; `clarusjs check` lists them.
- **Mixing both forms:** directives keep working. Components in either form use each other, and one component may keep a directive the script form has no counterpart for, like `@context` next to `defProps()`.

