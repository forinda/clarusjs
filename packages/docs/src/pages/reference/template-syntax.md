---
title: "Template syntax"
group: "Templates"
order: 1
description: "Every directive and binding in .tscl templates, on one page."
---

# Template syntax

<p class="td-lead">Everything you can write in a <code>.tscl</code> file, with links to the guide.</p>

| Syntax | What it does | Guide |
|---|---|---|
| `defProps<T>()` (`<script lang="ts">`) | the component's typed inputs, by name (`const { a, b = 1 } = defProps<T>()`) or as `props.a` | [Inputs](/guide/inputs) |
| `defModel<T>(default?)` (`<script lang="ts">`) | an input the parent binds two ways (`[(name)]`), named like its variable | [Forms](/guide/forms#field-components) |
| `defEvents<T>()`, `emit('name', value)` (`<script lang="ts">`) | the events the component sends its parent, and sending one | [Events](/guide/events#from-a-child-island-to-its-parent) |
| `defContext(key, fallback?)` (`<script lang="ts">`) | read a value a component around this one provides, by [typed key](/reference/runtime#contextkey) | [Context](/guide/context#reading) |
| `provide(key, value)` (script) | provide a value to the components inside this one, by typed key or name | [Context](/guide/context#providing) |
| `@input name: Type = default` | an input, without a script (the same input as `defProps<T>()`'s) | [Inputs](/guide/inputs#without-a-script) |
| `@model name: Type = default` | a two-way input, without a script | [Forms](/guide/forms#without-a-script) |
| `@event name: Type` | an event, without a script (sent with `emit()` from a JavaScript `<script>`) | [Events](/guide/events#without-a-script) |
| `@context name: Type = default` | read a context by name, without a script (not in islands) | [Context](/guide/context#without-a-script) |
| `@extends input` {since=0.16.0} | the component stands for that element: its attributes, typed, land on its root (a declared input takes its name instead; the one passed wins over the root's own {since=0.38.0}) | [Components](/guide/components#a-component-that-stands-for-an-element-extends) |
| `@attrs input` {since=1.0.0} | `defAttrs()` without a script: every name passed that isn't an `@input`, placed with `[...]="$attrs"`; a tag, an element type, any type or nothing after it | [Components](/guide/components#without-a-script-attrs) |
| `@layout none` | a page without its folder and config layouts | [Layouts](/guide/layouts#folder-layouts) |
| `@import name from './x.tscl'` | use a component | [Components](/guide/components) |
| `@import { a } from './x.ts'` | import data | [Components](/guide/components) |
| `@import type { T } from './x'` | import types for inputs | [Inputs](/guide/inputs) |
| `@import './x.css'` | link a stylesheet, through Vite's CSS pipeline, on every page that uses the component | [Styles](/guide/styles#stylesheets) |
| `@type Name = …`, `@interface Name { … }` | a type for this file's inputs, as in TypeScript | [Inputs](/guide/inputs#types-in-the-file) |
| `@input count?: number` {since=0.44.0} | an optional input without a default, as `count?: number` in `defProps<T>()` | [Inputs](/guide/inputs#without-a-script) |
| `@input title: string;` {since=0.26.0} | any directive may end with a `;`, as the same line of TypeScript would | |
| `{{ expr }}` | print a value, escaped | [Holes](/guide/holes) |
| `x!`, `x as T`, `x satisfies T` {since=0.26.0} | TypeScript's assertions in any template expression or handler (`{{ user!.name }}`, `($event.target as HTMLInputElement).value`): removed from the output, checked by `clarusjs check`. Write `x as T`, not `<T>x` | [Type checking](/guide/type-checking#types-in-template-expressions) |
| `[name]="expr"`, `name="a {{ b }}"` | bind an attribute or a component input | [Attributes](/guide/attributes) |
| `[class.name]="on"`, `[class]="expr"` | toggle one class; or bind a class to a string, an object (its truthy keys) or an array, merged with `class="…"` | [Attributes](/guide/attributes#class) |
| `[style.prop]="v"`, `[style]="expr"` | set one property (`[style.--accent]`, `[style.font-size]`); or bind a style to a string or an object, merged with `style="…"` | [Attributes](/guide/attributes#style) |
| `[...]="attrs"` | set every key of an object as an attribute (written attributes win); on a component tag, as props | [Attributes](/guide/attributes#spread) |
| `[(value)]="x"`, `[(checked)]="x"` | bind a field two ways (`<input>`, `<textarea>`, `<select>`, a checkbox, a radio group); not a file field, whose files `(change)` reads | [Forms](/guide/forms#native-fields) |
| `[engine]="f"` | connect a [`form()`](/reference/forms#form) engine to a `<form>` (or a part of one): validation, errors on their fields, submit | [Form validation](/guide/form-validation#a-form-with-the-engine) |
| `[use]="fn"`, `[use]="[a, b]"` | run `fn(element)` in the browser once the island attaches; the function it returns runs when the element goes | [Events](/guide/events#on-an-element-use) |
| `(event)="handler"` | handle an event (islands); on a component, one of its events (`$event`, `$info`) | [Events](/guide/events) |
| `(event.mod)="handler"` {since=0.17.0} | modifiers, run before the handler: `.prevent`, `.stop`, `.self`, `.once`, a key (`.enter`, `.esc`, `.space`, `.tab`, arrows `.up`…, `.delete`, `.backspace`, `.home`, `.end`, `.pageup`, `.pagedown`, a letter or digit) and `.ctrl`, `.shift`, `.alt`, `.meta` for `(keydown)` and `(keyup)`; an unknown modifier is an error. `(window:resize)` and `(document:keydown)` never fire (a warning): listen in the script | [Events](/guide/events#modifiers) |
| `attach="idle"` | on an island's tag: load its code later (`load`, `idle`, `visible`, `interaction`) | [Lazy attach](/guide/lazy-attach) |
| `@if (a) { } @else if (b) { } @else { }` | conditional branches | [Conditionals](/guide/conditionals) |
| `@for (x of xs; track x.id) { } @empty { }` | repeat content | [Lists](/guide/lists) |
| `@for (x of xs; track x.id; let i = $index) { }` | name a row's `$index` (or `$count`, `$first`…) for a nested loop | [Lists](/guide/lists#nested-loops) |
| `@await (p) { } @then (v) { } @catch (e) { }` | show a promise's states: pending, its value, its error | [Fetching data](/guide/fetching#in-an-island-await) |
| `@transition ('fade', { mode }) { @if (…) { } }` {since=0.17.0} | play an island's `@if` branches, or its `@for` rows, in and out, with Vue's classes (`fade-enter-from`…), `mode`, `appear`, `duration` and hooks | [Animations](/guide/animations#transition), [lists](/guide/animations#lists) |
| `<fragment> … </fragment>` {since=0.16.0} | group elements without rendering one; takes no attributes | [Components](/guide/components#several-elements-without-a-wrapper-fragment) |
| `<slot />, <slot name="x">fallback</slot>` | where wrapped content goes | [Slots](/guide/slots) |
| `<icon name="set:name" />` | an icon, inlined as SVG at build time (built in, no import) | [Icons](/guide/icons) |
| `<cl-head> … </cl-head>` | tags the page adds to its `<head>` (`<title>`, `<meta>`), from anywhere in its template | [SEO](/guide/seo#titles-and-descriptions) |
| `@slot('x') { }`, `@slot('x', { item }) { }` | fill a named slot; receive what the slot passes (`<slot [item]="…">`) | [Slots](/guide/slots) |
| `$slots.x` | whether slot `x` was given content (fixed for a render; an `@if` on it alone may hold a `<slot />` in an island) | [Slots](/guide/slots#is-a-slot-filled) |
| `verbatim` attribute | show content as text | [Verbatim](/guide/verbatim) |
| `<script> … </script>` | make a component interactive | [State](/guide/state) |
| `<script server> … </script>` | run code on the server at render, with `await`; nothing ships | [Fetching data](/guide/fetching#on-the-server) |
| `<script inline> … </script>` | a script written out as is, run where it stands | [Styles](/guide/styles) |
| `<style scoped> … </style>`, `<style>`, `<style global>` | the component's CSS, scoped to it (`scoped`) or global | [Styles](/guide/styles) |
| `{{-- comment --}}` | a template comment, removed from the output |  |

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `TransitionOptions` | `clarusjs/motion` | What `@transition (name, options)` takes after the name. |
