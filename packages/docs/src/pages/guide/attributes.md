---
title: "Attributes"
group: "Templates"
order: 4
description: "Bind attributes, classes and styles: [name], {{ }} in values, [class.name], object and array classes, [style.prop], style objects, and spreading with [...]."
---

# Attributes

<p class="td-lead">Bind an attribute with <code verbatim>[name]="expression"</code>, put <code verbatim>{{ }}</code> inside a value, toggle classes and style properties one by one, or spread a whole object of attributes with <code>[...]</code>.</p>

<attr-demo />

```tscl
<button
  type="button"
  [class.on]="on"
  [style.--hue]="hue"
  [...]="{ 'aria-pressed': String(on), title: on ? 'On' : 'Off' }"
  (click)="on = !on"
>
  {{ on ? 'On' : 'Off' }}
</button>
```

For a longer example to edit (toggles, objects, style properties and a spread from state, and a link from data whose `javascript:` URL never reaches the page), pick **Attributes** in the [Playground](/repl).

## One attribute

```tscl
<a href="/guide/{{ slug }}" [aria-current]="active ? 'page' : false">{{ label }}</a>
<button [disabled]="saving">Save</button>
```

- `[name]="expression"` binds the whole value; `{{ }}` inside a written value binds part of it.
- Values are escaped.
- `true` adds a boolean attribute; `false`, `null` and `undefined` remove it. Except where `false` is a value: on the enumerated `spellcheck`, `draggable` and `contenteditable`, and the ARIA states `aria-expanded`, `aria-pressed`, `aria-checked` and `aria-selected`, `true` and `false` become `"true"` and `"false"` (`translate`: `"yes"` and `"no"`). A missing `aria-expanded` would mean nothing expands; `"false"` means it's closed. On every other `aria-*` attribute `true` becomes `"true"` (ARIA reads an empty value as not set, so `aria-hidden=""` wouldn't hide) and `false` removes it, so `[aria-current]="active ? 'page' : false"` leaves it off.
- On HTML's boolean attributes (`disabled`, `hidden`, `open`, `checked`, `required` and the rest), any falsy value removes it, as in Vue: `[disabled]="selected.length"` is off when nothing is selected, not `disabled="0"`. `''` keeps it on (as `disabled=""` does), and a string stays a value (`[hidden]="'until-found'"`). The same goes for a spread (`[...]`) and for attributes passed to a component.
- Inside an interactive component, attributes that read state update when it changes.
- `clarusjs check` types ARIA values, bound or written: `aria-live` takes `off`, `polite` or `assertive`, `aria-level` a number, and `role="buton"` or `[aria-expanded]="'maybe'"` is an error. A bare `aria-modal` is too: an empty value is ARIA's default, so write `aria-modal="true"`. A value typed wider, a `string` or a `number`, is accepted. [Lint](/guide/lint#rules) reports names HTML or ARIA doesn't have (`tabindx`, `className`, `aria-lable`).
- `{{ }}` inside a value takes text: a string, a number, `null` or `undefined` (left empty). `check` reports an object (`[object Object]`) or a boolean, which would read `true` or `false`, except in `class` and `aria-*`.

## Properties

A binding sets an attribute, except where the attribute doesn't do what you mean. Inside an interactive component, the browser sets the property instead:

- `[indeterminate]` on a checkbox (there is no such attribute), `[srcObject]` on `<video>` and `<audio>` (a `MediaStream`), `[muted]` on them (the attribute only sets the starting state) and `[selected]` on an `<option>` (once someone has picked an option, the attribute no longer moves the choice). The server still writes `muted` and `selected` as attributes, so the page starts right.
- On a custom element (a tag with a `-` that isn't a component), an object or a function is set as a property: `<my-chart [items]="rows" [format]="(n) => n + '%'">`. Strings, numbers and booleans stay attributes, so the server HTML has them; objects and functions are left out of it. URL attributes, `class`, `style`, `data-*`, `aria-*`, `value` and `checked` are always attributes. `clarusjs check` types such a binding by the element's declared properties (`HTMLElementTagNameMap`), and accepts anything on an element without declarations.

Outside an interactive component nothing runs in the browser: `[indeterminate]` there is a warning. `[innerHTML]`, `[outerHTML]`, `[textContent]` and `[innerText]` are build errors: write the text as the element's content, `{{ value }}`.

## Class

Toggle one class with `[class.name]`, or bind `[class]` to a string, an object or an array:

```tscl
<li class="tab" [class.active]="current === id">…</li>
<p [class]="{ error: failed, muted: !failed }">…</p>
<p [class]="['card', size, wide && 'card-wide']">…</p>
```

- An object adds its keys whose values are truthy; an array adds its entries, leaving out `false`, `null`, `undefined`, `0` and `''`, and may hold strings, objects and arrays (as [clsx](https://github.com/lukeed/clsx) does).
- In `class="card {{ wide && 'wide' }}"` a `false`, `null` or `undefined` part adds nothing, so it's `card` when `wide` is false, not `card false`. Parts still join as written, so `btn-{{ size }}` is `btn-sm`, and `0` stays `0`. In other attributes `false` is text: `title="a {{ flag }}"` is `a false`.
- Every class source on an element merges: `class="…"`, `{{ }}` in it, `[class]`, the toggles (last) and the component's scope class. Each class appears once, so `class="star" [class]="hover ? 'star on' : 'star'"` is `star on`.
- An element whose class ends up empty has no `class` attribute.
- In an island the whole `class` attribute is rewritten when state changes: a class an island script adds by hand is gone on the next update, so let the template own `class`.
- A class with characters an attribute name can't hold, like Tailwind's `w-1/2`, can't be a toggle: use the object form, `[class]="{ 'w-1/2': half }"`. `[class.md:flex]` is fine.
- On a component tag, `class` is static only (`<card class="wide" />`): it reaches the component's top-level elements.

## Style

Set one property with `[style.prop]`, or bind `[style]` to an object:

```tscl
<div [style.--accent]="color" [style.width]="progress + '%'">…</div>
<p [style]="{ fontSize: big ? '2em' : null, color: tone }">…</p>
```

- Property names in kebab-case (`[style.font-size]`) or camelCase (`[style.fontSize]`); custom properties (`[style.--accent]`) as written. `clarusjs check` reports a name that isn't a CSS property (`[style.colr]`).
- `null`, `undefined` and `false` leave a property out.
- Values are written as they are: no units are added, so `width: 50` is not `50px` (write `'50px'` or `n + 'px'`).
- Written `style="…"`, `[style]` and the properties merge, in that order.
- In an island, `[style.prop]` sets or removes only its own property, so properties set by other code (a `[use]` behaviour, say) stay. A bound `[style]` replaces the whole attribute.
- A property's value stays one value, in server-rendered HTML and in what an island renders in the browser (an `@if` branch, a `@for` row) {since=0.43.1}: one containing `;`, `{`, `}`, a comment, a `\` escape, an unpaired quote or parenthesis, or a `url()` the [URL check](#safety) refuses is left out, so data can't add other declarations. A bound declaration string (`[style]="'--split: ' + n + '%'"`) keeps its `;` but not the rest. A `data:` URL holds a `;`: put it in a declaration string, not in one property. An island's updates set each property through the browser's CSS parser, which takes one value only.

## Spread

`[...]="attrs"` sets every key of an object as an attribute:

```tscl
<input [...]="field" class="input" />
<a [...]="link">{{ label }}</a>
```

- **Written attributes win.** An attribute written on the element is kept, whatever the order or case (`TITLE` in the object loses to `title="…"`). `class` and `style` merge, the spread's first. For a literal object, the `spread-shadowed` [lint rule](/guide/lint#rules) points out a key that loses.
- **Same rules as one attribute.** Each value is escaped and URL-checked (`href: 'javascript:…'` becomes `about:invalid#unsafe`); `true`, `false` and `null` work the same.
- **Dropped, with a warning** (in development and at build, naming the place): event handlers (`onclick`: use `(click)` in an island), `srcdoc`, names that aren't attribute names, clarusjs's own markers (`data-cl-…`), JSX names (`className`: use `class`; `htmlFor`: use `for`), and objects or functions as values (write flat keys: `'aria-label'`, `'data-id'`).
- **Refused** on `<iframe>`, `<frame>`, `<embed>`, `<object>`, `<base>`, `<link>` and `<meta>`: a spread could set what they load. Write their attributes one by one.
- **In an island**, a spread that reads state follows it: new and changed keys are set, and keys that disappear are removed (only those it set).
- **One per element.**

On a component tag, `[...]="props"` passes every key as a prop, and props written on the tag win:

```tscl
<card [...]="cardProps" [tone]="'loud'" />
```

`clarusjs check` types it against the component's inputs: the object must provide the required inputs the tag doesn't write, with the right types. In an object literal, a key the component doesn't take (neither an input nor an [attribute it passes to its root](/guide/components#attributes-on-a-component)) is an error at that key {since=0.43.0}, as it would be written on the tag. A value passes whole, with fields the component doesn't take (`<post-card [...]="post" />`): they're dropped. So does a literal in parentheses (`[...]="({ … })"`), for one that passes more than the component may take on purpose, as a Markdown page does its layout.

## Safety

URL attributes such as `href` and `src` only accept relative URLs and `http:`, `https:`, `mailto:` and `tel:` (plus, for image attributes such as `<img src>`, raster `data:` images and object URLs, `blob:`, as for a preview of a picked file); anything else becomes `about:invalid#unsafe`. A bound `style` is escaped, and on the server a value that could reach past its place is left out (see [Style](#style)), but data still chooses what its own properties say, so don't put untrusted data in it.

Some attributes load a whole page, plugin, stylesheet or base URL into yours, so a URL from data there could embed anyone's page or restyle your site. These take static values only, and binding them is a build error naming the place:

- `srcdoc`;
- `src` on `<iframe>`, `<frame>` and `<embed>`;
- `data` and `codebase` on `<object>`;
- `href` on `<base>`;
- `sandbox`, `allow` and `referrerpolicy` on `<iframe>`, so data can't loosen what an iframe may do;
- `href` on `<link>`, unless its `rel` is static and loads nothing: `<link rel="canonical" href="{{ url }}">` is fine.

One exception {since=0.25.0}: an `<iframe>` or `<frame>` may show **a page of your own site** whose path depends on data, written as a path with values after it. Each value is URL-encoded, so it can't point the frame at another site or a scheme: a slug `evil.example/x` becomes `evil.example%2Fx`, text inside the path.

```html
<iframe title="Preview" src="/stores/{{ slug }}?preview={{ mode }}"></iframe>
```

Try it: each color is a page of this site, `/demos/swatch/{{ color }}`. The last choice tries to leave the path, and stays text inside it.

<frame-demo />

The path is written in the template and has at least one character after its first `/`, so even an empty value can't turn it into `//another.site`. `[src]`, `src="{{ url }}"`, `src="/{{ x }}"` and `src="https://…/{{ x }}"` stay build errors.

A value of `..` still moves up within your site (`/stores/..` is `/`), as in any URL: when that matters, check the value before it reaches the template (a slug pattern).

## Not supported, and why

| Instead of | Write | Why |
|---|---|---|
| `{...attrs}` (Svelte, JSX) | `[...]="attrs"` | every binding is `name="value"` in a template; `{...}` is a build error saying so |
| `[aria.label]` and other dotted names | `[aria-label]` | only `class.` and `style.` take a `.`; any other is a build error |
| `[style.width.px]="n"` (Angular units) | `[style.width]="n + 'px'"` | one way to write a value, and no hidden units |
| `.prop` / property bindings (Lit, Angular) | `[name]` | the template sets attributes, and the properties above where an attribute wouldn't work; for any other, a `[use]` behaviour gets the element |
| `class:name` / `style:prop` (Svelte) | `[class.name]`, `[style.prop]` | one syntax for each thing |
| `on…` attributes | `(click)="…"` in an island | handlers are wired by clarusjs, not written as text |

::: tip
For events, use `(click)="…"` inside an interactive component, not `onclick`.
:::
