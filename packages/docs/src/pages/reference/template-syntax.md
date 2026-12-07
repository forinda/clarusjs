---
title: "Template syntax"
group: "Templates"
order: 1
description: "Every directive and binding in .tscl templates, on one page."
---

# Template syntax

<p class="lead">Everything you can write in a <code>.tscl</code> file, with links to the guide.</p>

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
| `@extends input` {since=0.16.0} | the component stands for that element: its attributes, typed, land on its root (a declared input takes its name instead; the root's own attribute wins) | [Components](/guide/components#a-component-that-stands-for-an-element-extends) |
| `@layout none` | a page without its folder and config layouts | [Layouts](/guide/layouts#folder-layouts) |
| `@import name from './x.tscl'` | use a component | [Components](/guide/components) |
| `@import { a } from './x.ts'` | import data | [Components](/guide/components) |
| `@import type { T } from './x'` | import types for inputs | [Inputs](/guide/inputs) |
| `{{ expr }}` | print a value, escaped | [Holes](/guide/holes) |
| `[name]="expr"`, `name="a {{ b }}"` | bind an attribute or a component input | [Attributes](/guide/attributes) |
| `[use]="fn"`, `[use]="[a, b]"` | run `fn(element)` in the browser once the island attaches; the function it returns runs when the element goes | [Events](/guide/events#on-an-element-use) |
| `(event)="handler"` | handle an event (islands); on a component, one of its events (`$event`, `$info`) | [Events](/guide/events) |
| `@if (a) { } @else if (b) { } @else { }` | conditional branches | [Conditionals](/guide/conditionals) |
| `@for (x of xs; track x.id) { } @empty { }` | repeat content | [Lists](/guide/lists) |
| `@for (x of xs; track x.id; let i = $index) { }` | name a row's `$index` (or `$count`, `$first`…) for a nested loop | [Lists](/guide/lists#nested-loops) |
| `@await (p) { } @then (v) { } @catch (e) { }` | show a promise's states: pending, its value, its error | [Fetching data](/guide/fetching#in-an-island-await) |
| `@transition ('fade', { mode }) { @if (…) { } }` {since=0.17.0} | play an island's `@if` branches in and out, with Vue's classes (`fade-enter-from`…), `mode`, `appear`, `duration` and hooks | [Animations](/guide/animations#transition) |
| `<fragment> … </fragment>` {since=0.16.0} | group elements without rendering one; takes no attributes | [Components](/guide/components#several-elements-without-a-wrapper-fragment) |
| `<slot />, <slot name="x">fallback</slot>` | where wrapped content goes | [Slots](/guide/slots) |
| `<icon name="set:name" />` | an icon, inlined as SVG at build time (built in, no import) | [Icons](/guide/icons) |
| `@slot('x') { }`, `@slot('x', { item }) { }` | fill a named slot; receive what the slot passes (`<slot [item]="…">`) | [Slots](/guide/slots) |
| `verbatim` attribute | show content as text | [Verbatim](/guide/verbatim) |
| `<script> … </script>` | make a component interactive | [State](/guide/state) |
| `<script server> … </script>` | run code on the server at render, with `await`; nothing ships | [Fetching data](/guide/fetching#on-the-server) |
| `<script inline> … </script>` | a script written out as is, run where it stands | [Styles](/guide/styles) |
| `<style scoped> … </style>`, `<style>`, `<style global>` | the component's CSS, scoped to it (`scoped`) or global | [Styles](/guide/styles) |
| `{{-- comment --}}` | a template comment, removed from the output |  |
