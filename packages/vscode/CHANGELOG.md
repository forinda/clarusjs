# clarusjs for VS Code

## Unreleased

- The bundled compiler's `attribute-name` rule no longer flags attributes HTML allows: obsolete presentational ones (`<table border="1">`, `bgcolor`, `align`), RDFa, `<video>`'s and other specs' attributes, customized built-ins (`is="…"`) and SVG and MathML parts outside their wrapper; it does report another element's attribute and an `on…` name that isn't a handler, with closer hints (#2206, #2207, #2213, #2214, #2220).
- The accessibility rules follow the specs more closely: attribute names read case-insensitively (#2215), `accessible-name` after accname (#2216), `img-alt` exempts a captioned `<figure>` and covers `<area>` (#2217), `label-field` follows HTML's labelable elements (#2211), and ARIA 1.3's `sectionheader`, `sectionfooter` and `aria-actions` are known (#2210).
- `html-nesting` covers table text, `<select>`, `<option>` and `<nobr>`, and reports a cause once (#2208, #2218); the one-root quick fix no longer wraps table rows, list items, options or SVG parts in a `<div>` (#2209).
- A block keyword used as an attribute is an error, a `<script>` inside `<svg>` is content (#2212, #2221), and binding one of `window`'s own events on `<body>` warns (#2219).
- `{{ }}` given a Promise is an error in the editor, as on the server (#2225).
- The types `clarusjs check` generates accept `undefined` under `exactOptionalPropertyTypes` (#2253), import components and layouts by relative path (#2188), and no longer count a test file in a route folder as an endpoint (#2184); `render()` of a view that needs no props takes none (#2234).

## 0.12.0

- `clarusjs check` reads a `.load.ts` that re-exports `load` with `export * from './data.ts'` as one that exports it by name: what it returns is typed against the inputs (#2155).
- `clarusjs check` reports a layout's or a component's `load()` that can return a `Response` (`error(404)`, `redirect()`), in its `.load.ts`: only a page's own `load()` answers a request (#2145).
- The bundled compiler marks each `<icon>`'s `<svg>` with `data-icon="set:name"`, so the preview and the check see the same HTML as the build (#2137).
- Hovering over an `<icon>` whose Iconify alias flips or rotates it previews it as drawn, where it showed nothing before; the bundled compiler draws those aliases instead of refusing them (#2137).
- An `<icon [map]>` may name a map imported from a module (#2135): the editor reads the module as it is saved, checks `[name]` against its keys, and reports a missing export at the tag.
- The bundled compiler no longer counts a `const` that only an `<icon [map]>` reads as code, so a component holding one stays stateless (#2134).
- The bundled compiler's new lint rule `browser-global` (CL0099) warns about a component's script reading `window`, `document`, `localStorage` or another browser-only global where the server render runs it, outside `if (browser)` (#2133).
- A template error about two places links the other one (a name declared twice links its first declaration), and a repeated import has a quick fix that removes it (#2076).
- A lint finding links to its rule's explanation in the problems panel (`img-alt` → clarusjs.com/errors/CL0083); its code stays the rule's name. The bundled compiler gives every built-in lint rule a code (`CL0080`…`CL0098`) (#2076).
- The problems panel shows a coded error or warning's code (`CL0028`), linked to the page that explains it; a lint finding keeps its rule's name. The bundled compiler gives its script and style errors and warnings codes too (`CL0059`…`CL0079`), so every error it reports has one (#2076).
- A component whose root is a `<fragment>` or a lone `<slot />` is told it renders no element, not to "wrap these in one" (#2099).
- A project that maps `~` itself (`"~/*": ["./src/client/*"]` in tsconfig `paths`) gets its own mapping in go-to-definition and the other features that follow an `@import`, instead of the built-in `~/` → `src/` (#2096).
- The bundled compiler gives most of its own checks and warnings a code too (`CL0028`…`CL0058`; those from the script analysis and styles come later), explained by `clarusjs explain` and at clarusjs.com/errors (#2076).
- The bundled compiler gives its template syntax errors a code (`CL0001`…), explained by `clarusjs explain CL0019` and at clarusjs.com/errors. The problems panel shows them as before; the code and its link come in a later release (#2076).
- `clarusjs check` sees ambient declarations in plain `.ts` files outside `src/` (`declare global`), as `tsc` does (#2086).
- `clarusjs check` keeps the project's `noImplicitAny`, so a strict project's `.ts` files no longer get errors `tsc` doesn't give (an evolving array, a forwarded rest parameter) (#2091).

## 0.11.0

- Format Document on a file with Windows line ends (CRLF) keeps `\r\n` and is stable, and `@transition` around an `@await` formats (#2066, #2067).
- Moving a folder of components, or a Markdown page, updates the imports that reach it (#2062).
- A file opened outside the workspace folders gets its own app's components, not false errors (#2064).
- Format Document in a monorepo app uses the Prettier config at the workspace root (#2063).
- `@extends input` is highlighted as a directive, and template syntax inside an HTML comment is no longer coloured (#2065).
- Rename and references leave code samples in `verbatim` elements alone, and their content is no longer coloured as template syntax (#2061).
- The context warning names a component by its tag as written (`<menu-item>`), and a `components.dirs` folder outside `src/` is reported (#2028).
- The `attribute-name` quick fix no longer writes an attribute the element already has (`className` beside `class`): the warning says to remove it (#2025).
- A component imported by a relative path from outside `src/` is type-checked, not reported as a missing module (#2022).
- A `verbatim` element's closing tag may have space before its `>` (as Format Document lays it out), so formatting no longer changes what follows a code sample (#2020).
- A file saved with a UTF-8 byte order mark reads as without one: its first line's directive is highlighted and checked, not a false "one root element" error (#2019).
- A `<cl-head>` inside an interactive component's `@if`, `@for` or `@await` is a warning at the tag: when the browser renders that block again, its tags land in the body, not `<head>` (#1955).
- `[(value)]` on `<input type="file">` is an error at the binding: a file field's value is a fake path; read its files in `(change)` (#1932).
- `@input name?: Type` (an optional input without a default) is highlighted as a directive and checked as optional (#1918).
- An interactive component whose top-level element is a table part (`<tr>`, `<td>`, `<tbody>`…) is a compile error at that element: the browser moves its island wrapper out of the table, and attaching it failed (#1963).
- Content in the tag of a component with no default slot (`<badge>new</badge>`), which fails the render, is an error at the content, naming the slots it has (#1964).
- An `@input` or `defProps()` default that doesn't match its type is reported at the default (#1917), and an endpoint that a page at the same path answers for is a warning (#1924).
- New compile errors show where they are written: a name declared twice (two `@input`s, an `@input` and an `@model`, `@context` or `defProps()` prop, an `@event` twice), a declared `__cl_` name, a `def*()` call that isn't a top-level declaration, and a prop default that reads the script before it runs (#1913, #1914, #1915, #1916).
- `@attrs` and `$attrs`: the directive is completed, highlighted (its type as TypeScript) and has a snippet; `defAttrs()` accepts any element or type.
- Moving the cursor in a large component no longer runs the whole lint again for its quick fixes: findings are reused while the text is the same (#877).
- Semantic tokens fall back to the template grammar's colours (`semanticTokenScopes`): a binding's name keeps the attribute colour and `{{ }}` the embedded colour in themes without their own semantic rules, instead of a variable's and a macro's (#880).
- Highlighting: a ```` ```tscl ```` code block in a Markdown file is coloured as a template; template syntax inside `<svg>` and `<math>` (`@for`, `{{ }}`, `[attr.x]`, `(click)`) is coloured as elsewhere; an object literal first in a hole or a binding (`[format]="{ style: 'currency' }"`) is an object; a `verbatim` element's content is plain text; and `@empty` or `@else` in prose (`user@empty.com`) is no longer a keyword (#880).
- A template syntax error (an unclosed `@if`) shows even when the tsconfig names the content mapper but TypeScript 7 isn't running it: without the TypeScript 7 extension switched on, or in an untrusted folder, it showed nowhere (#879).
- Component tags complete as you type them (`<us` offers `<user-card>`), alongside the HTML elements. They were dropped over the language server protocol, so only HTML tags were offered (#878, #879).
- The extension lists the packages bundled into it, with their versions and licenses, in `dist/extension.bundled.json` and `dist/server.bundled.json` (#897).
- An interactive component's `@for` tracked by `$index` whose rows hold another `@for` is a warning: a reorder rebuilds every inner row; key the outer rows by their item (#845).
- A key in a component spread written as an object literal (`<card [...]="{ tittle: 1 }" />`) that the component doesn't take, neither an input nor an attribute it passes to its root, is an error at the key, as it is written on the tag (#830).
- A route folder's `./$types` also exports `LoadContext` and `RequestHandler` with the route's params, so a `load()` or an endpoint method is typed by its import alone (#896).
- An endpoint that exports `fallback` is no longer taken for a helper module, and `api()` types the methods the file doesn't export as `fallback`'s handler (#896).
- A `<slot>` with data directly in an island's `@for` row is no longer an error: it's a row template, and its fill is type-checked against what the slot passes (#1263).
- A new `variant-selector` rule: a `:scope[data-variant='x']` rule whose value isn't in the union of the prop the root binds `[data-variant]` to, and a member with no rule (#825).
- `defAttrs<'input'>()` in a component's script: hover, and the parent's attributes typed by the tag (#825).
- `[class]`, `class="a {{ x }}"`, `[class.x]`, `[style]` and `[style.x]` on a component tag are no longer errors: the bundled compiler folds them into the component's class and style, and they're type-checked as on an element (#825).
- `@placeholder { … }` after an `@if` is highlighted and completed as a block keyword, and the bundled compiler knows `?lazy` component imports (#1315).
- A model's field bound two ways on a component's tag (`<name-field [(value)]="value.city" />`) is no longer reported as read-only, as on an `<input>`: the write goes to the parent. A read-only input bound that way is still an error (#1826).
- Rename a component's prop (an `@input`, a `defProps<T>()` key, a model) from its declaration, a read in the component or an attribute where it's used: the declaration, its reads (`props.x`, the local), and `x="…"`, `[x]` and `[(x)]` on every tag of the component, in every app of the workspace, are renamed together. Renaming from a read no longer writes `heading: renamed` over an `@input heading`; a shorthand `{ name }` keeps its key, and strings, regular expressions and template text keep the old name. When the component declares the name again (a parameter, an `@for` item), the rename is declined (#878).
- A new `foreign-store` rule warns when an island's template reads another library's store (`counter.getState()`, a Preact signal's `.value`): it would show the server's value and never update.
- A monorepo opened at its root: each app in it gets its own components, hover and definitions, with no false errors on components used by name. It uses the clarusjs and Prettier its monorepo hoisted, and Find References covers every app that imports a shared component.
- In a fresh clone, components from libraries are known before `vite dev` or `clarusjs check` has run once.
- A new `spread-shadowed` rule warns at a key of a literal `[...]` object that an attribute (or a component's prop) written on the same tag takes: written ones win whatever the order, so the key is dropped.
- Several root elements in a component are an error, no longer a warning: shown once, as the `one-root` rule's, with its quick fix (wrap them in a `<div>`).
- The bundled compiler reports `props()`, `model()`, `events()` and `context()` (now `defProps()`, `defModel()`, `defEvents()` and `defContext()`) and an `@for` item or alias starting with `__cl_` in an island as errors, no longer warnings; the quick fix for the old names stays.
- The `unused-input` rule reports a `defProps<T>()` prop that nothing reads; it saw none before.
- The bundled compiler reports `process`, `Deno`, `Bun` or `require` in an island's input default or `defModel()` options, and as a shorthand property (`{ process }`) in an island's script, where it's written: they would reach the browser. A parameter or local of that name is the code's own.
- `defModel(() => d, { get, set })`: `clarusjs check` checks `get` and `set` against the model's type, where they're written, as functions (a `get` that takes only part of a union is an error); `defModel(undefined, { get, set })` has no fallback. The bundled compiler reports a name of the script they read that isn't set yet, resolved by scope (their parameters' defaults included), directly or through a function of the script's they call; the server keeps such a model as the browser does, and its script reads and writes it the same way (a field changed in place included), so the first render shows what the browser will (#833, #1789).
- The bundled compiler marks a `@for` row whose wiring can wait (`lazy:` in compiled output), so the browser wires a server row only once it's needed (#1301). Nothing changes in the editor.
- The bundled compiler writes a `@for` row's `row.id === selected` as a read of one flag per key, so the browser re-runs only the rows whose answer changed (#1301). Nothing changes in the editor.
- The bundled compiler accepts `[(value.trim)]`, `[(value.number)]` and `[(value.lazy)]` on a text field or a `<textarea>`; a misspelled modifier, or one elsewhere, is an error that says which it takes (#833).
- The bundled compiler accepts `.exact`, the mouse buttons `.left`, `.middle` and `.right` on mouse events, and `.ctrl`, `.shift`, `.alt` and `.meta` on mouse events too; `(click.right)`, and `.exact` on an event without keys or buttons, are errors that say what to write instead (#832).
- The bundled compiler accepts `@transition` around an `@await`, and type-checks its name and options as around an `@if` (#909).
- The bundled compiler wires a component's slot content with the context the component rendered it with: a `@for` row added in the browser that holds a menu (`<uiMenu>` with its trigger and items) no longer fails with `reads context "menu", which no component around it provides` (#1783).
- The bundled compiler accepts fallback content in an island's `<slot>` (`<slot>Nothing here yet</slot>`), which the server shows when nothing fills it. Fallback that reads state or inputs, or binds events, is an error that says to use `@if (!$slots.name)` beside the slot instead (#1263).
- `$slots.x` in a template is typed from the component's own slots: a boolean each, and an error for a slot it doesn't have. The bundled compiler accepts a `<slot />` inside an island's `@if` that reads only `$slots` (#1779).
- A route's generated `./$types` (`import type { Context, Params } from './$types'`) resolves in the editor once `tsconfig.json` has `"rootDirs": [".", ".clarusjs/types"]`, so a handler's or loader's `params` are typed by its route.
- `defProps<T>()` with a type imported from another file works when destructured: `const { title, done = false } = defProps<Task>()` names the props by the pattern, and each is typed as `Task['title']` in hovers, completions and errors.

## 0.10.0

- The bundled compiler's error for an imported type in `defProps<T>()` or `defEvents<T>()` names the import and what to write instead: the members with the imported types (`defProps<{ name: Task['name'] }>()`), or the object as one prop (`defProps<{ task: Task }>()`) (#1716).
- The bundled `clarusjs check`'s `context-provider` warning covers context reads through a typed key (`defContext(menuKey)`, with `menuKey = contextKey('menu')` in the script or the project module it's imported from), and a provider with such a key provides only that context (#1749).
- The bundled compiler and `clarusjs check` treat a default import of a `.tscl` file in `<script>` (`import Card from './card.tscl'`) as a component, as `@import` is: `<Card>` renders it and its props are checked, and importing one name twice is an error (#1765).
- A component's kebab-case tag (`<info-card>` for `@import InfoCard`) is coloured as a component, as `<InfoCard>` is (#1766).
- A component imported in `<script>` (`import Card from './card.tscl'`) works in the editor as an `@import` does: its tags are coloured, hovered and followed to the file, renaming it renames its tags, its path follows a moved file and is completed (#1765).
- A folder layout's own top-level `@slot('x')` fills are checked in the editor against the layouts around it, as the build checks them: a fill naming a slot none of them has is reported where it is, read from their open text, saved or not. With layouts set in the Vite config, which the editor doesn't read, fills aren't checked (#1746).
- The bundled `clarusjs check` reports a `form()` `messages` key that names none of the form's fields, validity flags, `schema` or `step` where it's written (#1758).
- The bundled compiler names a bound field by its path below its state (`[(value)]="form.email"` gets `name="email"`, `form.address.city` gets `name="address.city"`), unless it has a name of its own, is bound to the whole value (`[(value)]="query"`) or to a component's `@model`, is a radio, or may hold a secret (a password, a type or autocomplete set when rendered, a spread) (#1754).
- The bundled compiler writes a keyed island `@for` row's key into its marker (`<!--[r:KEY-->`), so when the list's length changed before attach the browser adopts the server's rows by key (#1753).

## 0.9.0

- The attributes of a `<script>` tag (`lang="ts"`, `server`) are coloured like any HTML attribute, no longer left in the default text colour.
- The bundled `clarusjs check` warns (`context-provider`) where a page or layout uses a component that reads a context without a default (`@context menu`, `defContext()`), directly or through the components it renders, and nothing around that use provides it, which fails at render (#864).
- A folder layout's top-level `@slot('x')` fill for a slot of a layout around it (a section layout filling the root shell's `sidebar`) is no longer reported as "@slot only works directly inside a component tag"; the bundled `clarusjs check` types it by that layout's slot and reports a name no layout around it has (#850).
- The bundled compiler warns at a `<style scoped>` block in a component whose top-level element is `<html>` (a full-document layout), which matches nothing, and suggests `<style global>` (#1736).
- A native event listened to on a component tag is typed from the component's root element: `(enterpictureinpicture)` on a component that renders a `<video>` is a `PictureInPictureEvent`, no longer reported as not an event of it (#1737).
- The bundled `clarusjs check` types `$event` from the element's own event map: `<video (enterpictureinpicture)>` is a `PictureInPictureEvent`, `<body (hashchange)>` a `HashChangeEvent`, no longer a `CustomEvent` (#832).
- The bundled compiler warns at a `<style scoped>` rule that starts outside the component (`html.dark .card`, `:root`, `:global(…)`), which matches nothing, and suggests `.card:is(html.dark *)` (#826).
- A page's `@slot('x')` fill for a slot of an outer layout (the root shell's `sidebar` from a page in a folder with its own layout) is no longer reported: fills are checked against the innermost layout that has each slot (#850).
- `clarusjs check` warns at a page or endpoint whose name mixes a `[param]` with other text (`[id].task.create.ts`), which is one literal segment (#1724).
- A type declared in the script and passed to `defProps<T>()`, `defEvents<T>()` or another factory is no longer marked as declared but never used (#1715).
- An island whose script declares a name that is also one of its `defProps()` props (`let method = state()` beside `props.method`) now follows that prop when its parent passes a new value.
- The bundled compiler accepts the `.passive` event modifier, and reports `.passive` with `.prevent`.
- A number or range field bound with `[(value)]` to state typed only as `string` is reported: the field writes numbers.
- Element spreads (`[...]="{ … }"`) are checked: an unknown attribute name or a wrong value is reported, as for single attributes.
- Element spreads take attributes without a DOM property (`itemprop`, `itemscope`, `itemtype`) and a readonly list of styles from props, and enumerated attributes (`draggable`, `spellcheck`, `translate`) take their keywords as strings.
- The bundled `clarusjs check` warns at an attribute passed to a component that is dropped today (the root writes it, or has its own `[...]`): from the next breaking minor the passed one is kept.
- The bundled `clarusjs check` warns at a page in a `(name)` folder: from the next breaking minor such a folder is a route group and leaves the URL.
- `admin.tscl` is typed with `admin/+layout.tscl`'s slots and inputs, as the build now wraps it in that layout.
- The bundled lint accepts `<title template>` and `template="false"` in a page's `<cl-head>` (the site's title template, opted in or out).
- `clarusjs mapper` is no longer listed in `clarusjs --help` (TypeScript starts it; nothing changes in the editor).
- The bundled `clarusjs check` types an input named `id`, `role` or `lang` by the component's own declaration, instead of `never` (#870).
- The bundled compiler reports `<slot [name]="…">` at the attribute: a slot's name is fixed (#862).
- Folding for `@if`, `@else`, `@for`, `@empty`, `@await`, `@then`, `@catch` and `@slot` blocks and `{{-- --}}` comments (#879), next to the tags' own.
- The bundled `clarusjs check` exits with 1 when its folder has nothing to check (#873). Nothing changes in the editor.
- The bundled compiler and `clarusjs check` support `<icon [name] [map]>` (#777): the editor types `[name]` against the map's keys and reports a map it can't read at the tag.
- The `attribute-name` lint rule says what to write instead of Vue, Angular or Svelte syntax (`@click` → `(click)`, `:title` → `[title]`, `v-if` → `@if`, `v-model` → `[(value)]`) (#874).
- The bundled compiler turns a `<link rel="preload">`'s relative `href` (`./x`, `../x`) into an import of the file (#1023), as the build does. Nothing changes in the editor.
- The bundled `clarusjs check` warns about a page with state that renders the document (`<html>`), itself or through a layout component: it never attaches (#1642).
- The bundled compiler records why each component is an island (#1654), for `clarusjs explain` and devtools. Nothing changes in the editor yet.
- The bundled `clarusjs check` leaves files starting with `_` out of `routes.d.ts` and `endpoints.d.ts`: they are private, not routes (#1649).
- The bundled `clarusjs check` reads the plugin's `pages` and `api.dirs` folders (#1620): pages and endpoints outside `src/pages` are checked, and listed in `routes.d.ts` and `endpoints.d.ts` at their prefix.
- The bundled `clarusjs check` parses an endpoint file again only once it changes, when writing `.clarusjs/endpoints.d.ts` (#1604).
- The bundled `clarusjs check` types an optional catch-all param (`[[...path]]`) as optional in `routes.d.ts`, so `href()` may leave it out (#1599).
- The bundled `clarusjs check` also writes `.clarusjs/endpoints.d.ts` (every endpoint's route and handlers, for `api()` from `clarusjs/fetch`, including endpoints exported by destructuring or re-exported with `export *`) next to `routes.d.ts` (#1594). Diagnostics are unchanged.
- A `{{` not closed yet (while typing) no longer stops the template's colouring for the rest of the file (#880): a later `<script>` or `<style>` body stays code and an `@import` stays a directive, and many of them no longer slow the colouring down.
- An event a component doesn't send, on its tag (`<star-rating (rtae)="…" />`), is reported against the component's own events (`'"close" | "rate" | "value-change"'`) instead of every DOM event's name (#833).

## 0.8.0

- A `this is T` method guard called with a variable (`@if (shape.isCircle(force)) { {{ shape.r }} } @else { {{ shape.side }} }`) narrows its object on both sides, and a tested method that declares `this` with several overloads (`@if (ops.f(value))`) is checked against all of them, instead of reporting errors the same code in a `.ts` file wouldn't have (#1567).
- The bundled compiler's error for `attach="…"` on a component whose script only declares now says `<x> only declares` instead of the wrong "has no <script>". Diagnostics are unchanged.
- The bundled compiler gives `useId()` ids made inside a `data-cl-persist` element, or inside the `data-cl-swap` region, their own id space in server output, so content a fragment swap keeps never shares an id with the new page (#1570). Diagnostics and completions are unchanged.
- A `this is T` method guard called with a flag (`@if (box.isReady(true)) { {{ box.value.length }} }`) narrows `box` again, instead of reporting `'box.value' is possibly 'undefined'`.
- A type guard inside a tested method call's receiver (`@if ((isGroup(entry) ? seen : done).has(entry))`) no longer shows a run of "';' expected" errors.
- A `<script>` syntax error on a line of its own (`const a = 1;` then a stray `@`) leaves out only that line: the statement before it is still declared, so the template's uses of it don't turn into errors. An unfinished line (`const a =` with `const b = 2` below it) is the one left out, not the statement after it.
- A method type guard in a template (`@if (nav.isGroup(entry)) { … } @else { {{ entry.href }} }`) and a type guard in `<script>` code (`if (isGroup(props.entry)) … else props.entry.href`) narrow a readonly input on the false side too, instead of reporting `Property 'href' does not exist` there (#1505).
- A syntax error in a `<script>` while typing (`let x = {`) is one diagnostic, no longer several "script: Unexpected token" errors and an "unclosed <script>"; the rest of the script and the template keep their diagnostics.
- An error at a quoted static attribute on a component tag (`<card my-thing="d" />`) is now underlined at the attribute's name, instead of having no place in the file.
- A component whose script only makes ids (`const id = useId()`, `let id = useId()` never assigned again, or `useId` imported under another name) is not an island, so errors that apply only to islands no longer show for it (#1526).
- Catch-all routes (`[...slug]`, `[[...slug]]`) are typed in the generated routes: their param is a `string`, and `href('/docs/[...slug]', { slug })` asks for it (#1347).
- A type guard in a template (`@if (isGroup(entry)) { … } @else { {{ entry.href }} }`, or `isGroup(entry) ? … : entry.href`) narrows an input in the `@else` branch and the ternary's false side too, instead of reporting `Property 'href' does not exist` there (#1505).
- Find All References and other requests that look at every file no longer read `.clarusjs/components.json` and rebuild the by-name component index once per file; the editor now watches `components.json` and picks up its changes (#1453).
- Typing `@` in a template now offers `@event`, `@layout`, `@extends` and `@transition` too (#1452).
- A component that declares a `class` or `style` prop gets a warning at the name: a parent's `class="…"` or `style="…"` goes to the component's root element, never to that prop. Completion no longer offers `[class]` or `[style]` for such a prop (#1475).
- One error in a `<script>` (a destructured prop whose name can't be a variable, `const { label } = defProps<{ 'data-x': string; label: string }>()`, or a renamed prop, `const { label: l } = defProps<…>()`) is one diagnostic at its name, no longer followed by "script: Unexpected token" and "unclosed <script>" errors (#1456).
- A comment in an `@input`, `@model`, `@context`, `@type` or `@interface` line (`@input label: string /* don't */`, or `// …` after the type) no longer turns into a wrong error far from it, or into part of the type (#1477).
- A comment after an `@event` or `@import` line (`@event change: string // note`), or several (`/* a */ // b`), is no longer part of the event's type or an error, and a `>` in a comment in `@type Name<…>`'s type parameters no longer closes them (#1480).
- Moving or renaming a `.tscl` file no longer writes an edit at character -1 for components used by name (no `@import`), which could corrupt files. Find All References on a by-name tag lists its tags in every file using it, and renaming one is refused: its name is its file's (#878, #879). A tag that an explicit import names in kebab case (`@import InfoBox …`, `<info-box>`) is no longer listed as a reference to a by-name `info-box.tscl`.
- `@transition`, `@event`, `@context`, `@layout` and `@extends` are coloured as keywords by the language server's semantic tokens too, as in other directives (#880). A line inside an element that starts like a directive (`@context docs <my-card>`) stays template text, and a comment in a directive with an apostrophe in it (`@event change: string /* don't */`) no longer hides the rest of the file from HTML completions and component links.
- A prop named with a reserved word (`class`, `default`, `for`…) in `const props = defProps<T>()` type-checks when read as `props.class`; `@input class` says to read it as `props.class` from `defProps<{ class: … }>()` (#1473).
- A prop whose name isn't an identifier (`'data-x'`) in `const props = defProps<T>()` type-checks when read as `props['data-x']`; `@input data-x` says to read it as `props['data-x']` from `defProps<T>()`, instead of "unknown or malformed directive"; an error on a quoted prop on a component's tag (`[aria-note]`) is placed at the attribute, not unmapped (#1474).
- A `@for` row's item changed in a handler after a function it calls (`sort(); t.done = true`) is written to that row where it is now, found by its `track` key, not to the index it had when the handler started (#1318). This holds for a row tracked by a key of its item (`track t.id`); a row tracked by `$index` or without `track` is still written by its index, and so are the loops around a row on its way there (`groups[i].items[…]`). Diagnostics are unchanged.
- `lens(count, …)` of an island's own state or model in its script is an error at the call, saying to change the part directly (`count.items[0].qty = …`): there it gets the value, not the signal. Of a `shared()` name, it says to lens the store: `shared(lens(store, 'qty'))`.
- A state changed in place in a script or handler (`items.push(x)`, `form.name = 'a'`, `todos[i].done = true`, a Map's `set()`) no longer shows the "changes items in place, so the page won't update" warning: the compiler now writes it as a copy, and the page updates. So does a `@for` row's item changed in a handler (`(click)="t.done = true"`), written to its list (`todos[$index].done`). The warning stays for an optional chain (`form.tags?.push(x)`), a row of a list worked out in the template, a row in a handler that also changes its list (`todos.reverse(); t.done = true`), and a logical assignment with a computed key that runs code (`form[next()] ||= await …`); there it suggests the copy to write.
- A destructuring assignment to states (`[a, b] = [b, a]`, `({ name, age } = profile)`) no longer shows the compiler's "script: Assigning to rvalue" error: it sets each state.
- A store's signal shown in a `{{ }}` hole (`{{ todos }}`, imported from a `.ts` module) is an error saying to read it with `.get()` (or, for a writable store, bind it with `shared()`): it showed the signal's fields, not its value.
- New lint rule `state-snapshot`: a top-level value worked out once from a signal and shown by the template (`const doubled = count * 2`) is flagged, with a quick fix to `derived(() => count * 2)`; it never followed `count`.
- A directive ending with a semicolon (`@import card from './card.tscl';`, `@input title: string;`, `@extends button;`) is no longer an "unknown or malformed directive" error.
- A `[style]` passed to a component (`<card [style]="{ color: 'red' }">`) may be an object or an array, as on an element: no longer "not assignable to type 'string'".
- `@layout` in a folder layout (`+layout.tscl`) is now an error where it is written: a folder layout can't choose its own layouts yet, and it used to be ignored silently.
- A page's top-level `@slot('x') { … }` fill for a slot of its folder layout (`+layout.tscl` in its folder or above) no longer shows "@slot only works directly inside a component tag", as `clarusjs check` no longer does. Layouts set in the Vite config (`layouts`) aren't read by the editor yet.
- `script-css-import` warns for a CSS module imported in a script (`import s from './card.module.css'`) too: its class names work, but no page links its stylesheet.
- A top-level `@import` after a rule in a `<style scoped>` block is an error at the `@import` (it ended up inside the component's `@scope`, where browsers ignore it).
- An unclosed `{`, a stray `}`, an unterminated string or an unclosed comment in a component `<style>` is an error where it is, instead of compiling to broken CSS.
- A component `<style lang="scss">` (any `lang` but `css` or `postcss`) is an error at the attribute: clarusjs compiles plain CSS. An attribute a `<style>` ignores (`module`, a misspelt `scope`) and `scoped` or `global` with a value (`<style scoped="false">` is still scoped) show a warning at the attribute.
- A script that destructures its props object with a prop's name (`const { tone, ...rest } = props`, after `const props = defProps<T>()`) no longer shows the compiler's "script: Unexpected token" error on the first line of the file.
- A misspelt `@for` clause (`trak row.id`) or a `track` with no key is reported at the clause, not the loop's head, saying what a clause can be. A block left open inside an element (`<ul> @for (…) { … </ul>`) is reported at the closing tag naming the block and where it opened, not only as "unexpected closing tag".
- The error for `[(value)]` on a `@for` row variable shows the path to bind from the loops it is in, each by its own index: `todos[$index].text`, and in a nested loop `groups[i].items[$index].text` with the `let i = $index` the outer `@for` needs. It used to say `rows[$index].…` whatever the list was named, and `$index` for every loop.
- `attribute-name` no longer flags `[indeterminate]` on an `<input>` or `[srcObject]` on `<audio>`/`<video>`: they bind DOM properties with no attribute, which the browser sets. Written as plain attributes (`indeterminate`), they are still flagged.
- New errors in an island's script: a destructured `state()`, `derived()` or `shared()` (`let { a, b } = state({…})`), and `count.set(…)` or `count.get()` on a state's name, each saying what to write instead (one state per name; `count = …`, `count`). In an event handler `count.set(…)` is a warning saying to assign, no longer advice to copy a Map.
- The errors for a reactive `<title>` and for JSON-LD in an island point to a component with neither a `<script>` nor an `@model` (an `@model` makes a component an island too).
- `non-reactive-update` no longer warns about a handler's write inside a block that binds the name (`@then (n) { <button (click)="n = 1"> }`, a `@for` row, a slot fill): there it isn't the script's `let`.
- A script that binds `state`, `derived` or `shared` itself (an import from another module, a function, a variable) where the compiler needs the runtime's shows the compiler's error at that name, saying to rename it or import it under another name, instead of "Import declaration conflicts with local declaration" or nothing.
- A script that imports `state`, `derived` or `shared` from `clarusjs/runtime` itself no longer shows "Import declaration conflicts with local declaration" on that import.
- New lint rules `html-nesting` and `script-css-import` (warnings). `html-nesting` flags nestings the browser's HTML parser rewrites, naming both elements and what the browser does: a `<div>` (or a list, a table, a heading…) inside `<p>`, `<a>` in `<a>`, `<button>` in `<button>`, `<form>` in `<form>`, `<li>` in `<li>`, a heading in a heading, table parts outside a table and other elements straight in one. `script-css-import` flags `import './x.css'` in a script, which no page links: `@import './x.css'` in the template instead.
- A write in a template expression (`{{ count++ }}`, `[title]="n = 2"`, an `@if` condition, a `@for` list or `track`) is an error where it's written: it ran at every render and looped in an island. So is one in a function the expression runs as it's read (`(() => n++)()`, `items.map(…)`); a callback the template holds (`[use]="(el) => (box = el)"`) may still write. A handler that writes a `@for` row's item or `$index` is an error too, as `[(value)]` on it already was. New lint rule `non-reactive-update`: a plain `let` that a function or handler changes and the template shows is flagged with the line to write, `let n = state(0)`.
- New errors for `@for` and its blocks, each where it's written: an `@else` or `@empty` no block takes (after a `@for`, an `@else` showed as page text), a `track` that doesn't read the row (`track byId`, a function never called, or `track (x) => x.id`: every row got the same key; a local of the key's own named like the row doesn't count), an `@if`, `@for` or `@await` inside `<textarea>`, `<title>` or `<style>` in an island (not an SVG `<style>`, whose content is markup), and in an island a block rendering `<tr>` rows straight inside `<table>` ("wrap the rows in <tbody>"). A `<title>` inside `<svg>` is no longer taken for raw text, except in content passed to a component, which may put it in a `<foreignObject>`.
- `@for` takes a list that may be `null` or `undefined` (an optional prop), as the page does: no more "possibly undefined" asking for `?? []`.
- `shared(x)` with a `derived()` (or anything else that isn't a `state()` or `from()` store) is an error saying what to pass: it passed before and failed when the page ran.
- Hovering `defProps`, `defModel`, `defEvents` or `defContext` in a script shows its docs and a link. Reading one as a value elsewhere (`const f = defProps`) is still an error.
- Binding completions say what they set: `[title]`, `[disabled]` and most others are attribute bindings (with what `true`, `false` and `null` do), and only the ones the compiler sets as DOM properties (`[selected]` on `<option>`, `[muted]`, `[indeterminate]`, `[srcObject]`, a custom element's object or function) are called property bindings. Before, every `[x]` was a "property binding". `[indeterminate]` and `[srcObject]` are offered too.
- Inside a static `role="…"` or `aria-*="…"`, completion offers ARIA 1.3's values, including the roles the HTML data lacks (`generic`, `paragraph`, `code`, `meter`…).
- ARIA values are checked, bound or written: `role="buton"`, `[aria-expanded]="'maybe'"`, `aria-live` set to `true`, a bare `aria-modal` (an empty value is ARIA's default). `[style.colr]` is an error naming a CSS property or `--custom-property`, and `{{ }}` in an attribute value is typed as text: an object, or a boolean outside `class` and `aria-*`, is reported. New lint rule `attribute-name`: an attribute HTML or ARIA doesn't have (`tabindx`, `aria-lable`) asks "did you mean…?", and JSX names (`className`, `ariaLabel`) and `xlink:href` have a quick fix.
- Hovering `state`, `derived`, `shared` or `effect` in a script shows its docs and a link, not only its type.
- The error for a key modifier on an event without keys (`(click.enter)`) names (keypress) too, which takes keys like (keydown) and (keyup).
- Template expressions and handlers take `!`, `as` and `satisfies` (and typed handler parameters): no more "invalid expression" or "invalid event handler" for `{{ user!.name }}` or `($event.target as HTMLInputElement).value`, and no false "declared but never read" for what such a handler uses. A wrong cast is reported where it is; `<T>x` is an error saying to write `x as T`.
- New lint rule `for-outer-row`: in a nested `@for`, an inner row that reads neither its item nor `$index` but uses `$first`, `$last`, `$even`, `$odd` or `$count` is flagged: those are the inner loop's, and the message shows how to name the outer row's (`let first = $first`).
- In a `.ts` test next to a component, `import { render } from './x.tscl'` is typed with the component's props (a wrong or unknown prop is an error), and `attach` is known; before, the import was an error ("has no exported member 'render'").

## 0.7.0

- New lint rule `event-name`: `(window:resize)` and `(document:keydown)`, which listen on the element and never fire, are flagged with what to write instead (the listener in the script; not on a component or custom element, whose own event can have that name), and a misspelled DOM event on an HTML element (`(clik)`, `(onclick)`, `(keyDown)`) asks "did you mean (click)?".
- `[srcObject]` on `<video>`/`<audio>` is typed as the DOM property (a `MediaStream`), and a custom element's bindings (other than URL attributes, `class`, `style`, `data-*`, `aria-*`, `value`, `checked`) take its declared property type, or anything. `[innerHTML]`, `[outerHTML]`, `[textContent]` and `[innerText]` are reported as errors; `[indeterminate]` outside an island is a warning.
- `<select [value]>` marks the matching option `selected` in the server HTML, as `[(value)]` does; an option without a `value` matches by its text.
- Hovering a component's event shows `name: Type`, as hovering an input does, not an `@event` line: components declared with `defEvents()` read in their own form.
- A handler written as a function (`(click)="inc"`, `(click)="obj?.save"`, `(click)="(e) => f(e)"`) is checked as an event callback: an inline function's parameter takes the event's type, a named function's declared parameter is checked against it (an unannotated one stays `any`), and one that takes no event (`() => count++`) is fine. A handler that isn't a function, like `(click)="n"`, is reported where it's written. `await` in a handler no longer shows a type error.
- `[(value)]="value.street"` (or `value[$index].street`) inside a component's model is no longer flagged as writing a read-only property.
- Writing to a prop declared with `defProps()` says "prop count is read-only", not "@input count is read-only".
- A component has one root element: several at the top, a root `<fragment>`, or `@for` at the top are flagged once (`one-root`), and the quick fix wraps them in a `<div>`. A plain `<style>` is no longer flagged.
- A file with many unclosed `{{` in attribute values, or unclosed `@if (` conditions, no longer slows the editor down on every keystroke.
- Highlighting a line with a thousand or more opening brackets (`{`, `[`, `(`) no longer takes seconds: such a line is left plain. A line of 20,000 nested `{` took several seconds to tokenize, and now takes milliseconds.
- The script form's factories are `defProps()`, `defModel()`, `defEvents()` and `defContext()` (were `props()`, `model()`, `events()`, `context()`). A call by an old name shows a warning (`deprecated-factory`) with a quick fix that renames it; the snippets use the new names.
- `state<Row>(initial)` from a readonly input is no longer a type error.
- A reactive `{{ }}` in `<title>`, `<textarea>` or `<style>` in an island says what to write instead.
- `<iframe src="/stores/{{ slug }}">` (a path of your own site, values after it) is no longer flagged as a URL that can't come from data.
- New lint rule `factory-shadow`: a script's own `props`, `model`, `events` or `context` (an import, a function) is an error when the script also calls that name as a factory, which the compiler always reads as the factory.
- With TypeScript 7.1, hovering where a script declares a component's API shows its type and doc: `const props = props<T>()`, the names of `const { label } = props<T>()`, `const emit = events<T>()` and each event in `events<{ … }>()`. Only their uses hovered before.
- `(a ?? []) as T[]`, `(a) satisfies T` and `<T>(a)` in a `<script lang="ts">` no longer show "script: Unexpected token" on the next line.
- Hovering a component's tag, or picking it from completion, shows its description: the `{{-- … --}}` comment its file opens with, as a JSDoc describes a function. Its props, two-way bindings and events follow as before.
- Components used by name without an `@import` (your own in `src/components/`, and libraries' such as `<ui-field>`) are no longer checked as HTML elements: `<ui-field [(value)]="…">` no longer shows "an element binds two ways only with [(value)] (input, select, textarea) or [(checked)]". `clarusjs check` and the build were already right.
- In `<style scoped>`, `.card {}` now styles the component's top-level element with that class, so nothing is flagged and no `:scope.card` is needed (`:scope` still works). `@keyframes` in a scoped block are the component's own.
- Large components and Markdown pages (a page of highlighted code) are parsed about twice as fast, so their diagnostics come back sooner after an edit.
- With `noUnusedParameters` in the project's tsconfig, an event handler that doesn't read `$event` (or `$values`, `$info`) is no longer flagged as "declared but its value is never read" (with TypeScript 7.1's content mapper).

## 0.6.0

- `props()`, `model()` and `events()` in a plain `<script>`, typed with JSDoc (`/** @type {{ name: string }} */`), are understood: their type errors show for the component and where it's used, as with `<script lang="ts">`.
- Exporting a value from a component's `<script>` says why it can't, and where it goes instead: a `.ts` module the component imports (a type can still be exported).
- The `component`, `island`, `field` and `page-data` snippets declare their inputs in the script form (`props()`, `model()` in `<script lang="ts">`). The `@input` and `@model` snippets stay for components without a script.
- Hover on `$event` shows the event itself (`PointerEvent & { … currentTarget: HTMLButtonElement }`), and type errors name it, instead of an internal `__cl_Event<…>` type.
- `effect()` in a component's script needs no import, like `state()` and `derived()`: no more "Cannot find name 'effect'".

## 0.5.0

- Components that declare their API in `<script lang="ts">` work in the editor: `props()` (also destructured, `const { label, size = 'sm' } = props<Props>()`), `model()`, `events()` and `context()`. 0.4.0 reported their TypeScript as an error.
- TypeScript in component scripts (`<script lang="ts">`) is accepted; the compiler's errors still show as you type.
- Completion and hover on such a component's tag: its props, models (`[(x)]`) and events, as for `@input`.
- Hover on a prop shows its doc comment (`/** … */` before it), and a prop that's optional without a default shows as optional.
- JSDoc types in plain `<script>` components (`/** @type {string} */`) are read for hovers and checks.

## 0.4.0

- Tailwind CSS IntelliSense recognizes `.tscl` files and suggests classes in quoted attributes.
- `@event name: type` and `@layout none` highlighted as directives; a component's `@event`s completed and hovered as `(name)` bindings.
- Components used by name (`<text-field>`, no `@import`): completed, hovered and followed to their file.
- `@slot('row', { item })`: the names a fill receives are highlighted as TypeScript.

## 0.3.1

- Fix: the language server stopped right after starting ("n.makeRe is not a function"), so 0.3.0 had no errors, hovers or completion in `.tscl` files.

## 0.3.0

- **Icons.** `<icon name="set:name" />` works in the editor: names complete from the Iconify sets the project installed, with a preview of each icon; hover shows the icon; an unknown name or a missing set is an error at its place. Before, every `<icon>` was reported as "icons are resolved at build time".
- **Hover on a component's props** (`[title]`, `[(open)]`, `(rate)`) shows the input or model as the component declares it, with its type and default, or the event it sends. With TypeScript 7.1's content mapper set up, script variables and bindings get TypeScript's own hover too.
- **Template lint**, as you type: an `<img>` without `alt`, a `<label>` naming no field, an unused input or import.
- **Format Document** formats `.tscl` files with your project's Prettier and `@clarusjs/prettier-plugin`, as the Prettier CLI does.
- **`@await`, `@then` and `@catch`** are highlighted as control keywords, with TypeScript in their parentheses, and completed as directives; **`<script server>`** is highlighted as TypeScript.
- Renames, references and folders: fixes for renames across several files, closed files, folders added later, and `<script>` / `<style>` bodies.
- The extension bundles minimatch 11 (GHSA-g3hv-75wg-m249, a pattern amplification in minimatch before 11.0.1).

## 0.2.0

The extension now runs the clarusjs language server (`@clarusjs/language-server`, bundled), the same one other editors use.

- **Template errors as you type**, from the clarusjs compiler, at their place. With TypeScript 7.1's content mapper set up, syntax errors come from it instead, so a mistake shows once.
- **Components:** completion of the file's imported components and of their inputs, models and events; hover shows where a component comes from and what it takes, with multi-line types whole; go to definition from a tag or its `@import`.
- **References and renames:** Find All References for a component; rename a component in a file; renaming or moving a `.tscl` file updates the `@import`s that point to it (Markdown pages too).
- **HTML, CSS and Emmet** in templates and `<style>`, with the binding forms of attributes (`[disabled]`, `(click)`, `[(value)]`).
- **Semantic colouring** of the template syntax.
- In a trusted workspace the server uses your project's own `clarusjs` compiler (when it's recent enough), so the editor agrees with your build.
- Needs VS Code 1.91 or later.

## 0.1.0

The first release.

- `.tscl` templates are highlighted: HTML, with TypeScript in `{{ }}` holes, `[prop]`, `(event)` and `[(model)]` bindings, `@if`/`@for` blocks, `@input`/`@model`/`@type`/`@interface` and `<script>`; CSS in `<style>`; `{{-- comments --}}`. Component tags are tags, not unknown HTML.
- Hover and completion for the HTML: tags and attributes with their docs, and their binding forms (`[disabled]`, `(click)`, `[(value)]` on fields). The components a file imports complete as tags, and hover shows where each comes from, its inputs and the events it sends.
- Snippets for new pages (`page`, `page-layout`, `page-data`), components (`component`, `island`, `field`), template pieces (`@if`, `@for`, `@slot`, `{{`, `[()]`…) and `.load.ts` files.
- Toggle Block Comment writes `{{-- --}}`; brackets and quotes close themselves; Emmet works as in HTML. A file icon for `.tscl`.
- Type errors, hover and completion inside expressions come from TypeScript 7.1 with clarusjs's content mapper (a `contentMappers` line in `tsconfig.json`): see https://clarusjs.com/guide/editor.
