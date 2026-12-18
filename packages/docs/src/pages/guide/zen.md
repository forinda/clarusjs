---
title: "The Zen of Clarus"
group: "Introduction"
order: 2
description: "The principles behind clarusjs: what it promises the people who use it, and the yardstick for every change to it."
---

# The Zen of Clarus

<p class="td-lead">What clarusjs holds to. For people building with it, these are promises. For people working on it, they are the questions a change has to answer. When two of them pull apart, talk it through in the open.</p>

<ol class="zen">
  <li><strong>Clear beats clever.</strong> Templates read like the HTML they make, and the compiled output stays readable enough to open and follow. <a href="/reference/compiler">The compiler</a></li>
  <li><strong>You can always see where a line runs.</strong> On the server, at build time or in the browser: never a guess. <a href="/guide/rendering-modes">Rendering modes</a></li>
  <li><strong>HTML first; JavaScript earns its place.</strong> A component with no state ships nothing. Only the interactive parts of a page become islands. <a href="/guide/islands">Islands</a></li>
  <li><strong>Small is a feature.</strong> Size budgets are tests: the build fails before a page gets heavier. <a href="/guide/performance">Performance</a></li>
  <li><strong>Server code never reaches the browser.</strong> Secrets, loaders and server modules stay on the server, and the build refuses to bundle them for the browser. <a href="/guide/environment-variables">Environment variables</a></li>
  <li><strong>Everything dynamic is escaped.</strong> Safe output is the default, not an option you have to remember. <a href="/guide/holes">Holes</a></li>
  <li><strong>Errors say where.</strong> Every error names its file, line and column, in words a person can act on. <a href="/guide/type-checking">Type checking</a></li>
  <li><strong>Stable syntax is a promise.</strong> The template syntax and the script form change only by adding, or with <code>clarusjs migrate</code> and a deprecation first. <a href="/reference/cli#clarusjs-migrate">clarusjs migrate</a></li>
  <li><strong>The platform before a dependency.</strong> Native dialogs, popovers, forms and <code>@scope</code> first; a library only when the platform can't. <a href="/guide/ui-primitives">UI primitives</a></li>
  <li><strong>Measure, then decide.</strong> Choices rest on numbers, and the ones rejected are written down with the reason, so nobody measures them twice. <a href="https://github.com/forinda/clarusjs/blob/main/docs/decisions.md">Measured and rejected</a></li>
  <li><strong>A test before the fix.</strong> A bug is fixed by first showing it fail. <a href="https://github.com/forinda/clarusjs/blob/main/CONTRIBUTING.md">Contributing</a></li>
  <li><strong>Build what the docs site needs.</strong> This site is built with clarusjs, and every feature proves itself here first. <a href="/guide/what-is-clarusjs">What is clarusjs?</a></li>
  <li><strong>Accessible by default.</strong> Keyboard, focus and screen readers work without extra effort from you. <a href="/guide/accessibility">Accessibility</a></li>
  <li><strong>Plain words for people.</strong> In the docs, in error messages and in reviews: say what happened and what to do next. <a href="https://github.com/forinda/clarusjs/blob/main/CODE_OF_CONDUCT.md">Code of Conduct</a></li>
</ol>

<style>
  .zen { display: grid; gap: 0.9rem; padding-inline-start: 1.5rem; }
  .zen li::marker { color: var(--muted, currentColor); font-variant-numeric: tabular-nums; }
  .zen strong { display: block; }
</style>
