---
title: Accessibility
group: "Site quality"
order: 2
description: What this site's layout does for keyboard and screen reader users, and how to do the same in yours.
---

# Accessibility

<p class="td-lead">clarusjs sends plain HTML, so most of accessibility is the markup you write. This site's layout is a working example: these are the patterns it uses, each checked by its Playwright tests (with axe).</p>

## Skip link

The first thing in the body is a link to the main content. It stays off screen until it has keyboard focus, so a keyboard user can skip the header and the page list with one key press:

```tscl
<a class="td-skip-link" href="#td_content">Skip to content</a>
…
<main id="td_content" tabindex="-1"><slot /></main>
```

`tabindex="-1"` lets the link move focus to `<main>` without making it a tab stop.

## Landmarks

One `<header>`, one `<main>`, one site `<footer>`, and a `<nav>` with an `aria-label` for each list of links ("Main", "Pages", "Previous and next"). Screen reader users move between them directly. A callout is a note inside the content, not a landmark: it is an `<aside role="note">`.

## The current page

The page's own link in the sidebar has `aria-current="page"`, and the section in the top bar `aria-current="true"`, so the position is announced, not only shown:

```tscl
<a [href]="item.href" [aria-current]="item.href === path ? 'page' : false">{{ item.title }}</a>
```

A `false` attribute value leaves the attribute out.

## Controls

Every control is a native one: the theme toggle and copy buttons are `<button>` elements with a name, the mobile page list is a checkbox (it works without JavaScript), and code-group tabs are radio buttons. Code blocks that can scroll sideways have `tabindex="0"`, so they can be scrolled from the keyboard.

## Ids for labels and ARIA {since=0.28.0}

A label, a hint or an ARIA relation points at another element by its id: `<label for>`, `aria-describedby`, `aria-labelledby`, `aria-controls`. In a component used more than once on a page, a written id (`id="email"`) is a duplicate, and the second label points at the first input. `useId()` from `clarusjs/runtime` returns an id unique on the page; make more from it with a suffix:

```tscl
<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const props = defProps<{ label: string; hint: string }>()
  const id = useId()
</script>

<p>
  <label [for]="id">{{ props.label }}</label>
  <input [id]="id" [aria-describedby]="id + '-hint'" />
  <small [id]="id + '-hint'">{{ props.hint }}</small>
</p>
```

The same field twice, each label tied to its own input and each hint read out with it:

<div class="id-demo">
  <id-field label="Name" hint="As on your passport." />
  <id-field label="Email" hint="We send the receipt here." />
</div>

- **On the server** each request counts from 0 after a prefix made from the page's URL (`cl-1x2y3z-0`, `cl-1x2y3z-1`…), so a page renders the same ids, and a prerendered page is the same on every build, as long as its render order and its `useId()` calls stay the same (a component shown on one request and not the next shifts the ids after it). Requests never share the count, and each page has its own prefix. The prefix is a 53-bit hash of the URL, so two pages can still share ids, though only rarely: about 1 in 180 million for a 10,000-page site.
- **Kept elements keep ids nobody else uses.** With [fragment navigation](/guide/fragment-navigation), an element a swap keeps (`data-cl-persist`, or layout content outside the swapped region) keeps the ids it was rendered with. Ids made inside a `data-cl-persist` element (or a component written with it) come from that element's own space, made from its key, and the swapped region's from the page's region space, so the next page's ids never match a kept one, even after coming back to a page whose render has changed. Make the id inside the kept content: an id a script makes and uses in that component's own `data-cl-persist` element is the page's; put the element in a component placed inside it, or write `data-cl-persist` on the component's tag.
- **No state needed.** A script that only makes ids (and declares props) is not an island: the component ships no JavaScript.
- **In an island** the id the server made goes to the browser with the island's state, and attach uses it, so the ids in the page never change. Ids made in the browser, in an `@if` branch or a `@for` row it renders, count separately (`cl-b0`, `cl-b1`…), so they never clash with the server's.
- **Call it at the top level of the script**, `const id = useId()`, once per id the component needs. A call elsewhere (in a function, or in the template) makes a new id each time it runs.
- **With no request in flight** (calling a component's `render()` directly in a test) ids come from the `cl-b` count, which keeps going between renders: render through the handler for reproducible ids.

The button below names the panel it opens with `aria-controls`; the island keeps the server's id:

<id-disclosure />

```tscl
<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
  let open = state(false)
</script>

<div>
  <button type="button" [aria-controls]="id" [aria-expanded]="open ? 'true' : 'false'" (click)="open = !open">Shipping details</button>
  <p [id]="id" [hidden]="!open">Orders leave the warehouse within two working days.</p>
</div>
```

SVG references need page-unique ids too: two copies of an icon with its own `<linearGradient id="fade">` share one gradient, and hiding the first breaks the second. Name the gradient with `useId()` and refer to it the same way:

```tscl
<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
</script>

<svg viewBox="0 0 24 24" aria-hidden="true">
  <defs><linearGradient [id]="id"><stop offset="0" stop-color="gold" /><stop offset="1" stop-color="orange" /></linearGradient></defs>
  <circle cx="12" cy="12" r="10" [fill]="'url(#' + id + ')'" />
</svg>
```

## When a branch goes {since=0.38.0}

When an `@if` branch that holds focus is removed (a panel closed with its own Close button, an edit field left with Enter, a step's Next), focus moves to the first focusable element after the block: the replacing branch's, if it has one, else what follows. Without it, focus would drop to `<body>` and a keyboard user would start again from the top of the page. Focus moves once the event that removed the branch is handled, so the key that closed it (Enter in a field) doesn't also press what replaced it. With `@transition`, it never lands in the copy still leaving. A focus you set yourself after the change (in a handler, after `await tick()`) wins.

## After navigation

With [fragment navigation](./fragment-navigation.md) or [client routes](./client-routes.md), the page changes without a reload, so a screen reader hears nothing and focus would stay on the link that was clicked. clarusjs handles it: after each swap or client render, focus moves to the new content (the `#hash` target if the URL has one, else a field marked `autofocus` in the new content, not one in an element kept across the swap, else the page's `<h1>`, else `<main>`), and the new page title is announced in a polite live region. A heading or `<main>` that gets focus this way gets `tabindex="-1"`, so it doesn't become a tab stop; to hide its focus ring after a click but keep it for keyboard users, use `[tabindex="-1"]:focus:not(:focus-visible) { outline: none; }`. Full page loads need none of this: the browser already does it.

## Motion, menus and contrast

- **Reduced motion.** Visitors who set "reduce motion" get no transitions or animations; this site's stylesheet ends with a `prefers-reduced-motion` reset you can copy.
- **Menus.** This site's page list opens *in place* on phones (it pushes the page down, covering nothing), so the rest of the page stays usable. A menu that *overlays* the page should make everything behind it `inert` while open, so focus and screen readers stay in the menu.
- **Contrast.** Text and highlighted code meet WCAG AA (4.5:1) in light and dark, checked with axe on every build of this site. `@clarusjs/content` uses GitHub's `*-default` themes, whose colours were made for contrast, with darker comments in the light theme. If you style code blocks yourself, keep their background close to the theme's own (white in light) and line highlights faint: every token has to stay readable on them.
