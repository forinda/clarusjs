---
title: "Styles"
group: "Templates"
order: 10
description: "Give components their own CSS with <style scoped>, scoped with native @scope, write global CSS, and import stylesheets that go through Vite."
---


# Styles

<p class="td-lead">A component can bring its own CSS in a <code>&lt;style scoped&gt;</code> block. Its rules reach the component's own elements and stop at the rest of the page.</p>

```tscl
{{-- components/user-card.tscl --}}
<section class="card">
  <h2><slot name="title" /></h2>
  <slot />
</section>

<style scoped>
  .card { border: 1px solid var(--rule); border-radius: 8px; }
  h2 { margin-top: 0; }
</style>
```

## How scoping works

clarusjs uses the browser's own `@scope`. Every component's top-level elements carry a class unique to it, like `cl-c-card-1a2b`, merged with their own `class`. A `<style scoped>` block applies inside those elements.

- **A rule matches the component's top-level element and everything inside it.** `.card {}` styles `<section class="card">` itself, as in Vue and Svelte, and `p {}` styles a top-level `<p>` too. `:scope` is CSS for the top-level element, and still works: `:scope {}` styles it whatever its class.
- **The weight is what you write.** `.card` weighs one class, and a scoped rule still wins over a global rule of the same weight in the same layer, wherever that one comes: the browser prefers the rule whose scope is nearest. Layers count first: a scoped rule in an `@layer` loses to an unlayered global one.
- **Slot content** sits inside the component, so the component's rules apply to it too.
- **A context outside the component goes inside `:is()`.** `html.dark .card {}` matches nothing, since `html` is outside the component (the compiler warns): write `.card:is(html.dark *) {}`, which styles `.card` whether it is the top-level element or inside it.
- **A child component's top-level element is styled by its parent; its inside isn't.** This is Vue's rule. A parent can give a child component a margin or a border through the child's own class, but can't reach the elements inside it, whether or not the child has a `<style>`.

```tscl
@import userCard from './user-card.tscl'

<div class="list">
  <p>Teal.</p>
  <user-card />
</div>

<style scoped>
  p { color: teal; }                   /* the parent's own <p>, not any inside the card */
  .card { margin-block: 1rem; }        /* the card's top-level element: its class is "card" */
</style>
```

Pass a class to a component with `class="…"` on its tag: it lands on the component's top-level elements, after their own. The parent's scoped rules match it when the component is written inside one of the parent's own elements, as `<card>` is inside `<div class="list">` here.

```tscl
<div class="list">
  <user-card class="featured" />
</div>

<style scoped>
  .featured { background: lightyellow; }      /* the card sets no background: this applies */
  .list .featured { border-color: gold; }     /* the card sets its own border: this needs to be more specific */
</style>
```

When the parent's rule and the component's own set the same property with selectors as specific as each other, the component's wins, whatever their order: of two `@scope` rules, the one whose scope is nearer the element wins a tie, and the component's own scope is the element itself. So `.featured { border-color }` loses to the card's `:scope { border }`. Make the parent's selector more specific, as `.list .featured` above, or let the component put its own rules in a [cascade layer](#merging-utility-classes).

Every class and style form an element takes works on a component tag too {since=0.41.0}: `class="a {{ tone }}"`, a bound `[class]` (a string, an object or an array), `[class.name]` toggles, `[style]` and `[style.prop]`. They merge into the one class and style the component's top-level element gets, and in an island they follow its state.

```tscl
<tone-card class="note" [class.featured]="featured" [style.--edge]="featured ? '6px' : null">…</tone-card>
```

<div class="demo" id="class-forms-demo"><class-forms-demo /></div>

### Merging utility classes {since=0.41.0}

A passed class comes after the component's own, but with utility classes the order in `class` decides nothing: `px-2 px-4` applies whichever the stylesheet defines last. Two ways to let the parent's win:

- **A merger, on the server:** name a module with [`classMerge`](/reference/vite-plugin#classmerge), whose default export is `(own, passed) => string`, such as tailwind-merge's `twMerge(own, passed)`. The server's HTML gets the merged class, and the merger never reaches the browser. A block an island renders again in the browser joins the classes as written.
- **A cascade layer, with no code:** write the component's own rules in a layer, so any unlayered rule of the parent beats them whatever their order:

```css
@layer components {
  :where(:scope) { padding-inline: 0.5rem; }
}
```

The layer works for a component's scoped CSS, not for utility classes in its markup.

This site's merger lets a passed `tone-*` class replace a component's own: `<tone-chip class="tone-accent">` renders `class="tone-chip … tone-accent"`, without the chip's `tone-plain`.

<div class="demo" id="class-merge-demo"><tone-chip>plain</tone-chip> <tone-chip class="tone-accent">accent</tone-chip></div>

<scope-demo />

A component whose top-level element is another component, `<user-card class="featured" />` on its own, styles that component's top-level element as its own {since=0.38.0}: `:scope {}` and `.featured {}` both reach it, and nothing inside it does. Before 0.38 such a component's scoped rules matched nothing.

```tscl
@import scopeChild from './scope-child.tscl'

<scope-child class="wrapped" />

<style scoped>
  :scope { border-left: 3px dashed teal; }   /* the child's top-level element */
  p { text-decoration: underline; }          /* not the child's paragraph */
</style>
```

<scope-wrap />

The `cl-c-` class prefix is reserved for these marks.

### Parts of a compound component

A parent's scoped rules reach the top-level element of each component it writes inside one of its own elements, and stop there. A component at the top of the parent's template has no element of the parent's around it, so wrap it in one (a `<div>` here) for its class to match. A component written directly inside another component's tag, such as a menu's trigger, list and items inside `<ui-menu>`, sits inside that component's top-level element, so the parent's rules don't match it. Its class still lands, but only a global rule can use it. The same goes for the parts a component renders inside itself, such as a dialog's title.

```tscl
<div class="file-menu">
  <ui-menu id="file" class="file">
    <ui-menu-trigger class="trigger">File</ui-menu-trigger>
    …
  </ui-menu>
</div>

<style scoped>
  .file { margin-block: 1rem; }       /* matches: the menu's top-level element */
  .trigger { font-weight: 600; }      /* matches nothing: the trigger is inside the menu */
</style>
```

To style the parts, write a global rule that you scope yourself: a `@scope` block in a `<style global>` block (or in a stylesheet), on the parts' `data-part` and state attributes.

```tscl
<style global>
  @scope (.file) {
    [data-part='menu-item'] { padding-inline: 12px; }
    [data-part='trigger'][aria-expanded='true'] { color: var(--accent); }
  }
</style>
```

`@scope (.file)` keeps the rules to that one menu. A rule in a `<style global>` block applies to the whole page, so give the root a class no other element uses.

### A page inside its layout

A page usually wraps its content in a layout (`<docs>…</docs>`). That content is still the page's: when the page has a `<style scoped>`, the top-level elements it passes to the layout (to its default slot and to `@slot('name')`) carry the page's class too, so the page's rules reach them. This site's home page styles its bento grid that way. Without a `<style scoped>`, no class is added.

## Global styles

A `<style>` without `scoped` is plain CSS for the whole page, such as custom properties for the site. Write `<style global>` to say so.

```tscl
<style global>
  :root { --accent: #0b6e70; }
</style>
```

::: warning
A plain `<style>` is global, like `<style global>`. It used to be scoped: add `scoped` to keep one scoped to its component.
:::

## Animations

`@keyframes` in a `<style scoped>` block belong to the component: two components can each have a `spin` without clashing. The component's `animation` and `animation-name` in its scoped blocks use its own (quoted or not). Name the keyframes unquoted: `@keyframes "spin"` isn't renamed and stays global. A custom property an `animation` reads directly is followed too: with `--anim: spin` and `animation: var(--anim)` in the component's scoped blocks (the same one or another), `--anim` is set to the component's `spin`. One step only: a property that reads another (`--anim: var(--base)`) isn't followed, and neither is a property set outside the component's scoped blocks. A name in a `style` attribute isn't followed and still names the global keyframes: give such a name a `<style global>` block or a stylesheet. To share keyframes between components, put them in a `<style global>` block or a stylesheet.

```tscl
<style scoped>
  @keyframes spin { to { rotate: 1turn; } }
  .icon { animation: spin 1s linear infinite; }
</style>
```

## Values from the template

A `<style>` block is plain CSS: `{{ }}` holes aren't allowed in it. Pass values as CSS custom properties instead.

```tscl
<div class="bar" style="--width: {{ percent }}%"></div>

<style scoped>
  :scope { width: var(--width); } /* .bar is the component's top-level element: its :scope */
</style>
```

## Dark mode without a flash

A saved theme has to be on the page before it is first drawn, or visitors see the wrong colours for a moment. Put a small `<script inline>` at the top of your layout's `<head>`: it is written into the page as is and runs before anything is shown. This site does exactly that.

```tscl
<head>
  <script inline>
    try {
      const t = localStorage.getItem('theme')
      if (t) document.documentElement.setAttribute('data-theme', t)
    } catch {}
  </script>
  <link rel="stylesheet" href="/site.css">
</head>
```

Inline scripts take static attributes only and their content is never treated as a template. On client routes, the router runs the new page's inline head scripts, as a normal page load would.

## Stylesheets

Import a CSS file with `@import` and no name. It goes through Vite's CSS pipeline (PostCSS or Lightning CSS, minified and hashed), and every page that uses the component links it.

```tscl
{{-- layouts/docs.tscl --}}
@import '../styles/docs.css'
```

Each page links exactly the stylesheets it imports, directly or through its components, in import order with a layout's before the page's own. This site's whole stylesheet is imported that way, by its layout.

Import stylesheets in the template, not in the `<script>`: an `import './card.css'` there isn't linked into any page, and lint says so ([`script-css-import`](/guide/lint#rules)).

## How styles reach the page

A page links its imported stylesheets, then its components' `<style>`s: the components it uses, in the same order in dev and in a build. In a build that's one stylesheet, shared by the pages that use the same components {since=0.38.0} (before, every page got every component's, so a plain `<style>` in a component one page uses reached them all); components no page uses by its tag or `@import` (views your server code renders with `render(name)`) are in every page's. Client routes share one, as their shell links every one's. With fragment navigation, a swap turns off the components' stylesheet of the page it leaves, so an earlier page's never reorders the new one's. In dev it's one per component (`note.tscl.css`), so editing a component's `<style>` updates just that stylesheet in the browser, without a reload. With fragment navigation, a page that needs a stylesheet the current page doesn't have gets it before the swap.

::: info
`@scope` is supported in all current major browsers. In older ones, scoped rules are ignored.
:::

## Styles for every page

Put a site's base CSS (resets, fonts, custom properties, Tailwind) in the layout every page shares: a `+layout.tscl` at the top of `src/pages`, a [config layout](/guide/layouts#layouts-in-the-config), or the layout every page imports. Pick one of these:

| Way | Where it ends up | Through Vite |
|---|---|---|
| `@import '~/styles.css'` in the layout | a `<link>` clarusjs adds before the page's `</head>`, before the components' styles | yes: bundled, hashed, PostCSS, `url()`s |
| `<style global>` in the layout | the components' stylesheet: in a build, the page's `cl-styles-….css`, which holds it for every page the layout wraps; in dev, the layout's own `.tscl.css` | yes |
| `<link rel="stylesheet" href="/site.css">` written in the layout's `<head>` | where you write it | no: a file in `public/`, served as is |

```tscl
{{-- src/pages/+layout.tscl --}}
@import '~/styles.css'

<!doctype html>
<html lang="en">
  <head><title>My site</title></head>
  <body><slot /></body>
</html>
```

- **Every page that uses the layout gets it**, and only those: a page with `@layout none`, or with no layout, doesn't.
- **Use `@import`, not a script `import`.** An `import './styles.css'` in a component's `<script>` isn't linked into any page.
- **Tailwind** is a stylesheet like any other: import its entry CSS (`@import "tailwindcss"`) in the layout ([Tailwind CSS](/guide/tailwind)).
- **Scoped rules still win** over a global rule of the same weight in the same layer, and an unlayered global rule beats a scoped one in an `@layer` ([How scoping works](#how-scoping-works)).
- **The stylesheet must end up in `<head>`**, where it holds back the first paint until it loads. It does as long as the layout that renders the document is the outermost one: wrapped in another layout, its links land in the `<body>`, and the page paints unstyled first ([The document goes outermost](/guide/layouts#the-document-goes-outermost)).
