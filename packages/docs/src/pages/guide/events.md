---
title: "Events"
group: "Interactivity"
order: 6
description: "Handle DOM events in islands with (event) and $event, send events from a component to its parent with defEvents() and emit(), and listen to the window."
---

# Events

<p class="td-lead"><code>(event)="…"</code> runs code when an element in an island gets that event. The handler is a statement, or several separated by <code>;</code>, or a function to call; <code>$event</code> is the event.</p>

```tscl :playground
<script>
  let count = state(0)
  let note = state('')
</script>
<button (click)="count++">{{ count }}</button>
<input (keydown.enter)="save(note)" (input)="note = $event.target.value">
<form (submit.prevent)="save(note)">…</form>
```

- **Any event:** `(click)`, `(input)`, `(keydown)`, `(submit)`, `(focus)`, `(mouseenter)`, `(toggle)` and custom names like `(rate)`.
- **Typed:** `clarusjs check` types `$event` from the event name, a `KeyboardEvent` for `(keydown)` and a `SubmitEvent` for `(submit)`. `$event.target` is left loose, so `$event.target.value` reads without a cast.
- **A function:** a handler that is only a function, `(click)="increment"`, `(click)="cart.add"` or `(click)="(e) => pick(e.target)"`, is called with `$event`, as in Vue.
- **Modifiers** after the name, like `(submit.prevent)` and `(keydown.enter)`: see [below](#modifiers).

## Modifiers {since=0.17.0}

A dot after the event's name adds a modifier. They run before the handler, in this order, whatever order you write them:

| Modifier | What it does |
|---|---|
| a key: `.enter`, `.esc` (or `.escape`), `.space`, `.tab`, `.up`, `.down`, `.left`, `.right`, `.delete`, `.backspace`, `.home`, `.end`, `.pageup`, `.pagedown`, or a letter or digit (`.s`) | Runs only for that key (any of them, when there are several). For `(keydown)`, `(keyup)` and `(keypress)`; browsers fire `keypress` only for keys that type a character, so use `(keydown)` or `(keyup)` for `.esc`, the arrows and the other named keys |
| `.ctrl`, `.shift`, `.alt`, `.meta` | Runs only while that key is held: `(keydown.ctrl.s)`, and on mouse events too: `(click.shift)` {since=0.38.0} |
| `.exact` {since=0.38.0} | Runs only when the system keys held are exactly those written: `(keydown.ctrl.enter.exact)` skips Ctrl+Shift+Enter, and `(click.exact)` runs only for a click with none held. For key and mouse events |
| `.left`, `.middle`, `.right` {since=0.38.0} | On mouse events (`(mousedown)`, `(mouseup)`, `(pointerdown)`, `(pointerup)`, `(auxclick)`, `(contextmenu)`), runs only for that button. `(click)` fires for the main button only, so `(click.middle)` and `(click.right)` are errors: use `(auxclick.middle)` and `(contextmenu)`. On key events `.left` and `.right` are still the arrow keys |
| `.self` | Runs only when the event started on this element, not in a child |
| `.once` | Runs the first time only |
| `.prevent` | `$event.preventDefault()`: a form doesn't post, a link doesn't go |
| `.stop` | `$event.stopPropagation()`: handlers further out don't hear it. On an event that doesn't bubble (`focus`, `mouseenter`) the element's own listeners still run, a `[use]`'s or a widget's {since=0.35.0} |
| `.passive` {since=0.35.0} | Listens passively, for `(wheel)`, `(touchstart)` and `(touchmove)`: a scroll that starts on the island doesn't wait for the handler. It can't prevent, so `.passive.prevent` is an error |

```tscl
<form (submit.prevent)="send($values)">…</form>
<input (keydown.esc)="query = ''" (keydown.ctrl.enter.prevent)="search()">
<div class="backdrop" (click.self)="close()">…</div>
```

An event a key or `.self` skips isn't prevented or stopped either. Modifiers are the island's. Without JavaScript, a form posts the usual way. Once the island loader is running (a module script: it starts when the page has been read), a submit on an island that hasn't attached yet, or a click on an element in it with a handler or a `[use]` or inside a form, is held (a plain link goes at once) and happens once, after attach, so the modifiers apply then (see [lazy attach](/guide/lazy-attach)); one before that happens the usual way, as without JavaScript. If the island's code fails to load (a deploy removed its file, the visitor went offline), the held submit or click happens without it: the form posts and the link goes, as without JavaScript. A misspelled modifier, or a key on `(click)`, is an error where you wrote it; so is `.capture`, which clarusjs doesn't have.

## $values {since=0.17.0}

In a handler on a form, or on a field in one, `$values` is the form's fields as an object, by `name`: `{ email: 'a@b.c', tags: ['a', 'b'] }`. A name used more than once (checkboxes) gives a list, and for `(submit)` the button that submitted counts, as when the form posts. Use it for forms whose fields aren't bound one by one; `clarusjs check` types it as `Record<string, any>`.

## Async handlers

A handler may `await` (`(click)="saved = await save(note)"`): it then runs as an `async` function. Modifiers still run first, so `.prevent` happens before the wait. Nothing waits for an async handler, though, or for an async function a handler calls: the island doesn't know it's running, and if it fails, the browser reports an unhandled rejection. For a call from a button (save, delete, like), use [`action()`](/guide/fetching#actions-save-delete-like): `pending` while it runs, `error` when it fails (its `run()` never rejects), and a second click joins the first instead of sending it twice.

```tscl
<button (click)="remove.run(post.id)" [disabled]="remove.pending">Delete</button>
```

For several calls at once, one per row, and a change shown before the server answers, see [optimistic updates](/guide/fetching-recipes#a-feed-posts-and-likes-optimistic).

## How it works

Handlers are delegated: an island listens once per event type on its own element, and finds the handler for the element the event came from. Events that don't bubble, like `focus`, `blur`, `mouseenter`, `toggle`, media events and a `CustomEvent` dispatched without `bubbles: true`, are caught on the way down. So handlers inside `@if` branches and `@for` rows work as they appear and disappear, at no cost per row: an event finds its handlers through the elements it passes, however long the list.

Handlers run innermost first, along the path the event took when it started: a handler that removes its own element (a row's delete button) doesn't stop the ones further out. A handler that throws is reported, as an uncaught error is (`window.onerror` and error trackers see it), and the handlers further out still run.

One event's handlers update the page once, after they have all run {since=0.26.0}: `(click)="first = 'Ada'; last = 'Lovelace'"` runs an effect reading both names once, with both, and handlers on the element and on others further out in the same island update together. An island inside another runs its own handlers in a batch of its own, before the outer island's: if both write the same shared state, an effect can see the inner island's writes first. So the page shows the change after the handler returns: a handler that writes state and then reads the DOM it changes sees it as it was, and a call on an element the write shows or un-hides (`focus()`, `scrollIntoView()`, `showModal()`) does nothing, because the element is still `inert`, `hidden` or not inserted. Await [tick()](/reference/runtime#tick) first (`open = false; await tick(); trigger.focus()`), or do it in an `effect()`. Writes after an `await` aren't part of the event's update; each updates on its own, or [batch()](/reference/runtime#batch) groups them.

Edit shows a field in place of the name; the handler awaits `tick()` before selecting the field's text, since the field isn't on the page until then:

<tick-demo />

```tscl
<script lang="ts">
  import { tick } from 'clarusjs/runtime'
  let name = state('Ada Lovelace')
  let editing = state(false)
  let field: HTMLInputElement | undefined
  const keep = (el: HTMLInputElement) => { field = el; return () => { field = undefined } }
  async function edit() {
    editing = true // the field isn't on the page yet
    await tick() // now it is
    field?.select()
  }
</script>

@if (editing) {
  <input [(value)]="name" [use]="keep" (blur)="editing = false" />
} @else {
  <p>{{ name }} <button type="button" (click)="edit()">Edit</button></p>
}
```

While a handler runs, `$event.currentTarget` is the element the handler is on, as with a listener of its own (`$event.target` is where the event started, which can be a child of it). Read it in the handler, before any `await`: afterwards it is `null`, as for any event once it has been dispatched.

Events that happen before an island's code has loaded are not lost. A click, key press or submit on an island that attaches later (`attach="interaction"`, `"idle"` or `"visible"`) is replayed once it's ready.

## From a child island to its parent

::: tip Renamed in 0.25
`defEvents()` was `events()` until 0.25. The old name is an error since 0.38; `clarusjs migrate` renames the calls.
:::

Inputs go down; events go up. A component declares what it sends in its script with `defEvents<T>()`, one event per member of `T`, and sends one with `emit()`. The parent handles it on the component's tag, like an element's event:

::: code-group
```tscl [TypeScript]
{{-- star-rating.tscl --}}
<script lang="ts">
  const emit = defEvents<{ rate: number; close: void }>()
  let stars = state(0)
  function pick(n: number, event: MouseEvent) {
    if (emit('rate', n, { reason: 'click', event })) stars = n
  }
</script>
<div class="stars">
  @for (n of [1, 2, 3, 4, 5]; track n) {
    <button (click)="pick(n, $event)">{{ n <= stars ? '★' : '☆' }}</button>
  }
</div>

{{-- the parent island --}}
<star-rating (rate)="rating = $event" />
```
```tscl [JavaScript]
{{-- star-rating.tscl --}}
<script>
  /** @type {{ rate: number, close: void }} */
  const emit = defEvents()
  let stars = state(0)
  function pick(n, event) {
    if (emit('rate', n, { reason: 'click', event })) stars = n
  }
</script>
<div class="stars">
  @for (n of [1, 2, 3, 4, 5]; track n) {
    <button (click)="pick(n, $event)">{{ n <= stars ? '★' : '☆' }}</button>
  }
</div>

{{-- the parent island --}}
<star-rating (rate)="rating = $event" />
```
```tscl [Without a script]
{{-- star-rating.tscl: @event lines, a JavaScript script --}}
@event rate: number
@event close
<script>
  let stars = state(0)
  function pick(n, event) {
    if (emit('rate', n, { reason: 'click', event })) stars = n
  }
</script>
<div class="stars">
  @for (n of [1, 2, 3, 4, 5]; track n) {
    <button (click)="pick(n, $event)">{{ n <= stars ? '★' : '☆' }}</button>
  }
</div>

{{-- the parent island --}}
<star-rating (rate)="rating = $event" />
```
:::

- **`$event` is the value** the child sent (typed by its member in `defEvents<T>()`), and **`$info`** has the rest: `reason` (why it happened, as the child names it), `event` (the DOM event behind it, if any) and `cancel()`.
- **`$info.cancel()` vetoes it:** the child's `emit()` returns `false`, so the child can skip the change. The parent says no without taking the value over (no two-way binding needed).
- **`close: void`** sends no value: `emit('close')`.
- An event goes to the parent island and stops there. It isn't a DOM event the page sees: a child's `(change)` is never confused with an `<input>`'s inside it.
- `clarusjs check` checks both sides: the value `emit()` gets, and what the parent does with `$event`. A misspelled `(chnage)` is an error.
- The parent must be an island (its handler runs in the browser), and the child too (it emits from its script).
- On the server, `emit()` does nothing and returns `true`: a script that sends an event as it runs still renders.
- Modifiers are for DOM events on elements: `(rate.prevent)` is an error. Use `$info.cancel()` to say no.
- **Passing one on:** an event stops at its parent, so a component in the middle sends it again with its own `emit()`, with its reason and DOM event, and passes the veto back: `<star-rating (rate)="if (!emit('rate', $event, { reason: $info.reason, event: $info.event })) $info.cancel()" />`, with `rate` in its own `defEvents<T>()`.

The [forms demo](/guide/forms) uses both: the text fields send `(blur)`, and the languages combobox sends `(change)`, which the form cancels past three languages.

### Without a script

In a JavaScript `<script>`, `defEvents()` is typed with JSDoc: `/** @type {{ rate: number }} */` above it (the second tab). Or declare the events with `@event` lines at the top of the file, and send them with `emit()` (the third tab). They're the same events to the parent. `@event close`, without a type, sends no value.

## Events on what a component renders

A `(name)` the component doesn't declare as an event is the DOM event on what it renders, as in Vue: `(click)` on a button component is a click on its `<button>`, and `$event` is the `MouseEvent`.

```tscl
{{-- components/like-button.tscl: no script, no events of its own --}}
<button type="button" class="like"><slot /></button>

{{-- the parent island --}}
<like-button (click)="likes++">Like</like-button>
```

<fallthrough-demo />

- **Any DOM event that bubbles:** `(click)`, `(keydown)`, `(input)`… It's heard as it bubbles up from what the component renders, so a click on anything inside counts, content you pass it included. Events that don't bubble never arrive, so `clarusjs check` reports them: use `(focusin)` and `(focusout)` for focus and blur, `(mouseover)` and `(mouseout)` for entering and leaving.
- **A declared event wins:** a component that declares a `click` event sends its own `click` (with its value); the DOM click on it doesn't also reach you.
- **Checked:** `clarusjs check` types `$event` as that DOM event and reports a name that is neither one of its events nor a DOM event (`(clik)`).
- The parent must be an island; the component itself needs no script.

For a value the child edits, like a form field, bind it two ways with a model instead (`defModel<T>()`, see [Forms](./forms.md)). Use both together when the parent needs the value and to hear what happened.

## On an element: `[use]`

`[use]="fn"` hands an element to a function once the island attaches, for what a template can't say: focus it, measure it, start a third-party widget on it, or wire a behaviour from [`@clarusjs/ui-primitives`](/guide/ui-primitives).

```tscl
<script lang="ts">
  function grow(el: HTMLTextAreaElement) {
    const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px' }
    el.addEventListener('input', fit)
    fit()
    return () => el.removeEventListener('input', fit) // when the element goes
  }
</script>
<textarea [use]="grow"></textarea>
```

- **`fn(element)` runs in the browser,** once, after the island (or the `@if` branch, or the `@for` row) around it is wired, so it can set state the island shows. Not again when state it reads changes. On the server nothing runs: the element renders as written, with a `data-cl-u` marker.
- **What it returns, a function, runs when the element goes:** its `@if` branch closes, its `@for` row is removed, or the island leaves the page.
- **Several:** `[use]="[focusReturn, grow]"` runs each, and each one's cleanup.
- **Typed by the element:** `clarusjs check` types `el` by its tag, so `(el) => el.rows` on a `<p>` is an error.
- **It makes the component an island,** script or not: the function runs in the browser.
- **Not in a fill that receives data** from an island's `<slot>` (`@slot('x', { item }) { … }`), as with handlers there ([Slots](/guide/slots)): put the element outside the `@slot`.

All of an island's cleanups, and when each runs, are listed in the [runtime reference](/reference/runtime#when-cleanups-run).

## The window and the document

To listen beyond the island, for a shortcut or a resize, add the listener in the script and remove it when the island goes away:

```tscl
<script>
  import { browser, onDispose } from 'clarusjs/runtime'
  let wide = state(false)
  if (browser) {
    const fit = () => { wide = window.innerWidth > 900 }
    fit()
    window.addEventListener('resize', fit)
    onDispose(() => window.removeEventListener('resize', fit))
  }
</script>
```

`(window:resize)` or `(document:keydown)` on an element doesn't do this: it would wait for an event of that name on the element, so the compiler warns where it's written.

Nor does `(hashchange)`, `(popstate)` or another of window's own events on `<body>`: the browser sends them to `window`, and only body's `on…` attributes forward there. The compiler warns for those too.

The script also runs on the server, where there is no `window`: `browser` (from `clarusjs/runtime`) is true only in the browser. `onDispose` runs when the island is removed, after a navigation for example ([when cleanups run](/reference/runtime#when-cleanups-run)).

## Timers: a live clock

A timer works the same way: start it in the browser, stop it in `onDispose`.

```tscl
<script>
  import { browser, onDispose } from 'clarusjs/runtime'
  let now = state(Date.now())
  const time = derived(() => new Date(now).toLocaleTimeString())
  if (browser) {
    let timer
    const tick = () => {
      now = Date.now()
      timer = setTimeout(tick, 1000 - (now % 1000))
    }
    tick()
    onDispose(() => clearTimeout(timer))
  }
</script>

<time [datetime]="new Date(now).toISOString()">{{ time }}</time>
```

- **The server renders the time it renders at.** For a built page that can be hours ago, so the first `tick()` catches up as soon as the island attaches.
- **Ticks land on the whole second.** Each one waits for the next second (`1000 - now % 1000`), so the display changes with the clock, and a slow tick doesn't drift.
- **One timer at a time.** Each tick schedules the next, and `onDispose` clears the pending one, so clocks don't pile up across navigations.
- The text is in the browser's own locale and time zone, which can differ from the server's: the first tick puts it right.

The full component is in the repository's example app: `examples/counter/src/components/clock.tscl`.

Try it: hover and click the stars, type a note, press Escape or Enter.

<event-demo />
