---
title: "Lazy attach"
group: "Interactivity"
order: 5
description: "Load an island's code when the browser is idle, when it is visible or on first use."
---

# Lazy attach

<p class="td-lead">By default an island's code loads as soon as the page does. Add <code>attach</code> to load it later.</p>

<div class="table-wrap" tabindex="0">
<table>
    <thead><tr><th>Value</th><th>Loads</th></tr></thead>
    <tbody>
      <tr><td><code>attach="load"</code></td><td>as soon as the page loads (the default)</td></tr>
      <tr><td><code>attach="idle"</code></td><td>once the browser has nothing else to do</td></tr>
      <tr><td><code>attach="visible"</code></td><td>when it scrolls into view</td></tr>
      <tr><td><code>attach="interaction"</code></td><td>the first time someone clicks, types or focuses inside it</td></tr>
    </tbody>
  </table>
</div>

```tscl
<comments attach="visible" [post]="post.id" />
```

This counter is `attach="visible"`: its code loads as it scrolls into view (open the network panel to watch).

<div class="demo" id="visible-demo"><counter attach="visible" /></div>

Nothing the visitor does is lost while the code loads: clicks, key presses, input and form submissions inside the island are held and replayed once it attaches (a replayed event is a copy of the original: a key press keeps its key and modifier keys such as Ctrl; a held submit is submitted again instead, with the button that submitted it, so its `name` and `value` are sent). Key presses are replayed as `keydown` only: a `(keyup)` or `(keypress)` handler misses those. A form doesn't post in the meantime. Only clicks the island handles are held: on an element with an event handler or a `[use]`, or inside a form. A plain link in the island goes at once, as without JavaScript. The copy buttons on this site use `attach="interaction"`.
