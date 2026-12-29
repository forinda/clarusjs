---
title: "Animations"
group: "Templates"
order: 14
description: "Animate what @if and @for insert with CSS (@starting-style), what @if removes with @transition, page changes with view transitions, and respect reduced motion."
---

# Animations

<p class="td-lead">Most animation needs no JavaScript: CSS animates what an island's <code>@if</code> and <code>@for</code> insert, <code>@transition</code> plays what an <code>@if</code> removes before it goes, and page changes run as view transitions.</p>

## Which one?

Three things here are called a transition. They animate different things:

| Kind | Animates | Where | Written as |
|---|---|---|---|
| [CSS transitions with `@starting-style`](#entering-starting-style) | an element appearing (`@if`, `@for`, or on page load) | any page, no JavaScript | CSS: `transition` and `@starting-style` |
| [`@transition`](#transition) | an island's `@if` branches entering and leaving, and `@for` rows entering, leaving and moving into place | in an island; loads `clarusjs/motion` (about 3 KB) | a block in the template, plus Vue's classes in CSS |
| [CSS alone](#no-island-what-the-browser-opens-and-scrolls) | a popover, `<details>` or `<dialog>` opening and closing, and animations driven by scrolling | any page, no JavaScript | CSS: `allow-discrete`, `interpolate-size`, `animation-timeline` |
| [View transitions](#page-changes-view-transitions) | the whole page changing on navigation, from the old page to the new | the browser's View Transition API, turned on once with `viewTransitions()` | CSS: `::view-transition-*` |

Use `@starting-style` when only entering needs to animate, and `@transition` when leaving does too. View transitions are separate: they animate one page becoming the next, not an element inside a page. Both can run together.

## Entering: @starting-style

When `@if` shows a branch or `@for` adds a row in an island, the elements are inserted into the page. Give them a `transition` and say where they start from in `@starting-style`: the browser animates from there to their normal style.

```css
.panel {
  transition: opacity 0.3s, translate 0.3s;
}
@starting-style {
  .panel {
    opacity: 0;
    translate: 0 8px; /* fades and rises in */
  }
}
```

The same works for each row a list adds, here sliding in from the right:

```css
.rows li { transition: opacity 0.3s, translate 0.3s; }
@starting-style {
  .rows li { opacity: 0; translate: 24px 0; }
}
```

Try it:

<enter-demo />

- **It runs on first render too**: an element's first style comes from `@starting-style`, whether `@if` or `@for` inserts it later or the server rendered it, so what the page loads with animates in as well. Scope the rules to a class you add after load if only later insertions should animate.
- **Each element animates on its own**: to stagger rows, give them a `transition-delay` from `--cl-enter` {since=0.35.0}, which a row entering a `@transition` list gets: its place among the rows entering in that update, from 0 (`.list-enter-active { transition-delay: calc(var(--cl-enter) * 40ms) }`). A delay from `$index` would hold a row added to the end of a long list back by the whole list. A row moved by FLIP keeps its own inline `transform` and `transition-duration`.
- **Browsers without `@starting-style`** show the element at once, in its final style: nothing breaks.

### A flip clock

The same technique, taken further: each digit is a row of a `@for` keyed by its place and its value (`track cell.key`, a key like `` `${i}:${ch}` ``). When a digit changes, its key changes, so it's a new row, and a new row animates in. Its two leaves start from where a split-flap card would be: the old top half upright, the new bottom half folded up. Then the browser turns them into place, one after the other (`transition-delay`).

<flip-clock />

```css
.fold { rotate: x -90deg; transition: rotate 0.25s ease-in; }       /* the old top, folded away */
.fall { rotate: x 0deg; transition: rotate 0.25s 0.25s ease-out; } /* the new bottom, in place */
@starting-style {
  .fold { rotate: x 0deg; }   /* starts upright */
  .fall { rotate: x 90deg; }  /* starts folded up */
}
```

The whole clock is in `src/components/flip-clock.tscl` on this site: about 30 lines of script and markup, no animation code.

## @transition {since=0.17.0}

To animate what leaves too, wrap an island's `@if` in `@transition`, with a name. It works inside a page; it isn't the browser's view transitions, which animate page changes (below). The branch that's going stays in the page until its transition ends, and the one that's coming in gets classes to start from. These are Vue's classes, with your name as the prefix:

```tscl [src/components/info-panel.tscl] :playground
<script>
  let open = state(true)
</script>

<div>
  <button type="button" (click)="open = !open">Toggle</button>
  @transition ('fade') {
    @if (open) {
      <p class="panel">Hello</p>
    }
  }
</div>
```

```css
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s, translate 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; translate: 0 8px; }
```

| Class | On the element |
|---|---|
| `fade-enter-from` | for its first frame in: where it starts |
| `fade-enter-active` | for the whole enter: put the `transition` here |
| `fade-enter-to` | from the second frame until its enter ends |
| `fade-leave-from`, `fade-leave-active`, `fade-leave-to` | the same for leaving; once it ends, the element is removed |

An enter or leave ends when the element's animations do (CSS transitions, CSS animations and the Web Animations API alike), and after 5 seconds at most, counted from its start, frames or none (a hidden tab) {since=0.43.1}. `@transition { … }` without a name uses `cl-enter-from` and the rest. A leaving element can't be focused or clicked, and it no longer belongs to the island: focus in it moves to what follows the block ([accessibility](./accessibility.md#when-a-branch-goes)). If a branch comes back while its old copy is still leaving, the old copy goes at once and a fresh one enters: each branch has at most one copy leaving, so toggling between two branches shows at most two branch copies. With `out-in`, a branch comes in only once the leave has ended.

<transition-demo />

### Options

`@transition ('fade', { … })` takes options as its second argument. Their type is `TransitionOptions` from `clarusjs/motion`, for an options object you declare in a script (`const slow: TransitionOptions = { duration: 400 }`):

| Option | Does |
|---|---|
| `mode: 'out-in'` | the new branch comes once the old one has left, as the steps above do. `'in-out'`: the new one enters first, then the old one leaves. By default both run at once |
| `appear: true` | the branch the page loaded with enters too, when the island attaches: it takes its `-enter-from` style at once, then animates in. The server rendered it already shown, so it disappears and comes back as the island attaches (later still with `attach="idle"` or `"visible"`). To animate what the page loads with, use [`@starting-style`](#entering-starting-style), which runs before the first paint |
| `duration: 300` or `{ enter, leave }` | wait this long (ms) instead of the animations; under reduced motion, no wait and no classes, so its CSS doesn't start {since=0.39.1} |
| `css: false` | no classes: only the hooks run |
| `onBeforeEnter(el)`, `onEnter(el, done)`, `onAfterEnter(el)`, `onEnterCancelled(el)` | Vue's hooks. With a `done` parameter, the enter waits until it's called |
| `onBeforeLeave(el)`, `onLeave(el, done)`, `onAfterLeave(el)` | the same for leaving |

In the default mode, the leaving and the entering branch are both in the page for a moment. Take the leaving one out of the flow, for example with `.fade-leave-active { position: absolute }`, so the page doesn't jump. A branch whose top element is a stateful component animates that component's own root element.

### Lists

Around a `@for`, each row added enters and each row removed leaves, with the same classes. Rows that change places (a sort, or a row removed above them) slide to their new places, with a `-move` class while they go, as in Vue's `TransitionGroup`:

```tscl
@transition ('list') {
  @for (item of items; track item.id) {
    <li>{{ item.name }}</li>
  }
}
```

```css
.list-enter-active, .list-leave-active { transition: opacity 0.3s, translate 0.3s; }
.list-enter-from, .list-leave-to { opacity: 0; translate: 24px 0; }
.list-move { transition: transform 0.3s; }
```

clarusjs measures each row before and after the change, puts a moved row back with an inverse `transform`, then takes it off with `-move` added, so your `transition: transform` animates the move. A leaving row is pinned where it was (`position: absolute` at its place and width), so rows removed together each leave from their own spot and the rows below move up at once. Under reduced motion, rows take their places at once. A row whose key comes back while its old copy is still leaving (filtering as you type) shows once: the old copy goes at once and a fresh one enters. `mode` doesn't apply to lists, and `@empty` content comes and goes at once.

Inside an element with `data-cl-still`, rows come and go at once and nothing slides, for as long as it's there {since=0.38.0}. The [virtual list](https://ui.clarusjs.com/components/virtual-list) and grid set it while they swap the rows in view, so scrolling doesn't run leave transitions on rows that are only recycled, while rows the list itself adds or removes still animate. Set it yourself around a change that shouldn't animate. The demo above has it as a checkbox: with it on, rows added and removed swap at once.

### Loading {since=0.37.0}

Around an `@await`, its branches are what come and go: the pending content leaves as the promise settles and the `@then` (or `@catch`) content enters, and a new promise brings the pending content back the same way. With `out-in`, the result waits for the placeholder to be gone:

```tscl
@transition ('fade', { mode: 'out-in' }) {
  @await (report) {
    <p>Loading…</p>
  } @then (title) {
    <h2>{{ title }}</h2>
  } @catch (error) {
    <p role="alert">Couldn't load it.</p>
  }
}
```

### Animating a value that changes

To animate one value each time it changes (a count, a slide's title), make it a list of one row keyed by the value: a new key is a new row, so the old one leaves and the new one enters. This is Svelte's `{#key}`:

```tscl
@transition ('flip') {
  @for (n of [count]; track n) {
    <span class="count">{{ n }}</span>
  }
}
```

The flip clock above works the same way, one row per digit.

`@transition` needs an island (a `<script>` or a `@model` input), and wraps one `@if`, one `@for` or one `@await`. The transition code (3.0 KB gzip) loads only in islands that use it. A transition ends when the element's finite animations do, its descendants' included: an infinite one, such as a spinner inside the branch, is not waited for.

## No island: what the browser opens and scrolls

Some things open and close with no script at all: a popover (`popovertarget`), a `<details>`, a `<dialog>`. CSS alone animates them both ways, so the component stays stateless and ships nothing. `@transition` is only for what an island's `@if`, `@for` or `@await` removes.

A popover fades and rises in, and fades out the same way. `allow-discrete` lets `display` and `overlay` wait for the animation, so it isn't hidden before it ends; a `<dialog>` takes the same rules, with `[open]` for `:popover-open`:

```html
<div>
  <button popovertarget="tip" class="help">Help</button>
  <div popover id="tip" class="tip">Saved drafts stay for 30 days.</div>
</div>

<style scoped>
  /* only where popovers work: elsewhere the tip shows in place, rather than hidden for good, and the button, which
     would do nothing, isn't shown */
  @supports not selector(:popover-open) { .help { display: none; } }
  @supports selector(:popover-open) {
    .tip {
      --rise: 0.5rem;
      opacity: 0;
      translate: 0 var(--rise);
      transition: opacity 0.2s, translate 0.2s, display 0.2s allow-discrete, overlay 0.2s allow-discrete;
    }
    .tip:popover-open { opacity: 1; translate: none; }
    @starting-style { .tip:popover-open { opacity: 0; translate: 0 var(--rise); } }
  }
  /* reduced motion: the fade stays, the rise goes */
  @media (prefers-reduced-motion: reduce) { .tip { --rise: 0; } }
</style>
```

A `<details>` opens to its content's height. `interpolate-size` lets `block-size` tween to and from `auto`, and `::details-content` is the part that opens:

```css
details { interpolate-size: allow-keywords; }
details::details-content {
  block-size: 0;
  overflow: clip;
  transition: block-size 0.2s, content-visibility 0.2s allow-discrete;
}
details[open]::details-content { block-size: auto; }
```

Give the content a box of its own with `display: flow-root` when it starts or ends with a margin (a paragraph's): otherwise the margin isn't part of the height that tweens, and the item jumps by it when the animation ends.

Scrolling drives an animation with `animation-timeline`, here a bar across the top that fills as the page is read, and sections that fade in as they enter the viewport:

```css
/* only where scroll timelines work: elsewhere the animation would end at once, the bar full at the top of the page */
.progress { display: none; }
@supports (animation-timeline: scroll()) {
  .progress { display: block; position: fixed; inset: 0 0 auto; block-size: 3px; background: currentColor; transform-origin: left; animation: fill 1ms linear both; animation-timeline: scroll(root); }
}
@keyframes fill { from { scale: 0 1; } }

section { --rise: 1rem; animation: reveal 1ms linear both; animation-timeline: view(); animation-range: entry 0% entry 60%; }
@keyframes reveal { from { opacity: 0; translate: 0 var(--rise); } }

/* reduced motion: sections still fade in, without moving; the bar follows the reader's own scrolling, so it stays */
@media (prefers-reduced-motion: reduce) { section { --rise: 0; } }
```

In browsers without these, the sections show at once in their final style, and the bar isn't shown. Keyframes win over a plain declaration, so the reduced-motion rule changes the distance they use (`--rise`) rather than setting `translate` itself.

## Page changes: view transitions

View transitions are the browser's, for navigation: they animate the old page turning into the new one, and have nothing to do with `@transition`, which animates an `@if` inside an island. Between pages, turn on [view transitions](/guide/navigation#view-transitions) once, from any island (`viewTransitions()` from `clarusjs/navigation`), or with `viewTransitions: true` in the docs theme. Each page change then cross-fades, and you change the animation with the `::view-transition-*` pseudo-elements. For example, the new page slides in from the right and the old one leaves to the left:

```css
::view-transition-old(root) { animation: 0.3s ease both slide-out; }
::view-transition-new(root) { animation: 0.3s ease both slide-in; }
@keyframes slide-out { to { translate: -100% 0; } }
@keyframes slide-in { from { translate: 100% 0; } }
```

While a transition animates, the page doesn't take clicks (the browser sends them to the transition, not to the elements under it): keep page-change animations short.

Name a part of the page (`view-transition-name: hero`) and it animates on its own, from where it was to where it is on the new page. [Try it on two demo pages](/demos/view-transitions/one): a card named the same on both moves and grows between them.

## Reduced motion

Some visitors ask their system for less motion. Keep fades, drop movement:

```css
@media (prefers-reduced-motion: reduce) {
  .panel, .rows li { transition: opacity 0.2s; translate: none; }
  .fade-enter-active, .fade-leave-active { transition: none; } /* @transition: nothing to wait for, so it goes at once */
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none; } /* named parts move in their group */
}
```

The demo above does this.
