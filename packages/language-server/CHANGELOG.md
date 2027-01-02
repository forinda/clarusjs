# @clarusjs/language-server

## 0.12.5

### Patch Changes

- [#2255](https://github.com/forinda/clarusjs/pull/2255) [`b49bb5a`](https://github.com/forinda/clarusjs/commit/b49bb5a27a7715a92df8e55d34f91e86f75b1216) Thanks [@forinda](https://github.com/forinda)! - Each package but `clarusjs` says in its README that it stays 0.x on purpose, outside clarusjs's 1.0 promise, as the stability page lists them ([#2196](https://github.com/forinda/clarusjs/issues/2196)).

## 0.12.4

### Patch Changes

- [#2164](https://github.com/forinda/clarusjs/pull/2164) [`6d1bc17`](https://github.com/forinda/clarusjs/commit/6d1bc17e122726c0ce8fb116c6bf1d8373d7d581) Thanks [@forinda](https://github.com/forinda)! - `clarusjs check` follows `export * from` in a `.load.ts`, through relative modules: a page's `load()` brought in that way is typed against its inputs, and a layout's or component's one that can return a `Response` is reported at the `export *` line. It used to skip them ([#2155](https://github.com/forinda/clarusjs/issues/2155)).

- [#2164](https://github.com/forinda/clarusjs/pull/2164) [`3bbfd3f`](https://github.com/forinda/clarusjs/commit/3bbfd3f33fcdb774909216fb51ca0ed50c3b1983) Thanks [@forinda](https://github.com/forinda)! - `<icon>`'s `<svg>` says which icon it is: `data-icon="set:name"` (`data-icon="lucide:rocket"`), to style or test by, with `svg[data-icon]` for every icon or `[data-icon="lucide:rocket"]` for one. A `data-icon` the tag sets itself is kept instead ([#2137](https://github.com/forinda/clarusjs/issues/2137)).

- [#2161](https://github.com/forinda/clarusjs/pull/2161) [`5635589`](https://github.com/forinda/clarusjs/commit/56355898ad2fba094ed77c2bf2d884e404c305b1) Thanks [@forinda](https://github.com/forinda)! - `<icon>` supports Iconify aliases that flip or rotate their icon (`hFlip`, `vFlip`, `rotate`), drawn as Iconify's own renderers draw them ([#2137](https://github.com/forinda/clarusjs/issues/2137)). They threw "doesn't support yet" before. Flips and turns add up along a chain of aliases, and a body's `<defs>` stay outside the transform. The editor's hover previews them turned or flipped, where it showed nothing before.

## 0.12.3

### Patch Changes

- [#2138](https://github.com/forinda/clarusjs/pull/2138) [`c862b10`](https://github.com/forinda/clarusjs/commit/c862b103ac8ed1cc7341cfa21c8e424a921b2d2c) Thanks [@forinda](https://github.com/forinda)! - An `<icon [map]>` can name a map imported from a module, from a component's `<script>` or with `@import` ([#2135](https://github.com/forinda/clarusjs/issues/2135)): `@import { STATUS } from '~/status-icons'` then `<icon [name]="status" [map]="STATUS" />`. The map is an `export const` of an object literal (`as const` and `satisfies` are fine). It is read from the module's text when the site builds and never run, so it costs no JavaScript and a component without state stays HTML. Several components can share one map.

  - `clarusjs check` types `[name]` against the imported map's keys, and the editor reads the map too, as it is saved.
  - In dev, editing the map module draws the new icons.
  - New: `iconModule(specifier, fromFile, aliases?)` from `clarusjs/icons`, the compiler's `iconModule` option, and a fifth `iconModule` parameter to `checkIcons()`.
  - `clarusjs check`'s `views.d.ts` now declares an `@import`ed value that an `@input` type names with `typeof` (`@input status: keyof typeof STATUS`), as it already did for a script's imports.

## 0.12.2

### Patch Changes

- [#2106](https://github.com/forinda/clarusjs/pull/2106) [`14612a8`](https://github.com/forinda/clarusjs/commit/14612a896881e8e793c4943aaa9c4711c5c8c41b) Thanks [@forinda](https://github.com/forinda)! - Error codes in the tools ([#2076](https://github.com/forinda/clarusjs/issues/2076)): the MCP server's `check` gives a coded error's code and the page that explains it (`CL0004: clarusjs explain CL0004, or https://clarusjs.com/errors/CL0004`) under its line, and the language server gives a coded error or warning its code, linked to that page in the editor's problems panel. A lint finding keeps its rule's name as its code.

- [#2107](https://github.com/forinda/clarusjs/pull/2107) [`1754b44`](https://github.com/forinda/clarusjs/commit/1754b449cd32d11e075c4af621d13c91e2d0bfd2) Thanks [@forinda](https://github.com/forinda)! - A lint finding links to its rule's explanation ([#2076](https://github.com/forinda/clarusjs/issues/2076)): its code stays the rule's name (`img-alt`), and the problems panel links it to the page of the rule's CL code.

- [#2110](https://github.com/forinda/clarusjs/pull/2110) [`a68a943`](https://github.com/forinda/clarusjs/commit/a68a9439773727591fa26cc5783964fb5af148ce) Thanks [@forinda](https://github.com/forinda)! - An error's other places and fix reach agents and editors ([#2076](https://github.com/forinda/clarusjs/issues/2076)): the MCP `check` tool prints a note naming the other place and says when `check --fix` applies a fix, and the language server shows the other place as related information and offers a template error's fix (a repeated import) as a quick fix.

## 0.12.1

### Patch Changes

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`db9af24`](https://github.com/forinda/clarusjs/commit/db9af24c4438256fd8ae36022d45874f851861c3) Thanks [@forinda](https://github.com/forinda)! - A `.tscl` file saved with a UTF-8 byte order mark (as some Windows editors do) reads as without one: a directive on its first line is a directive again, so `clarusjs check`, `clarusjs migrate` and the build no longer report a false "a component has one root element", and `check --fix` no longer wraps the directive in a `<div>` ([#2019](https://github.com/forinda/clarusjs/issues/2019)).

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`425e9dc`](https://github.com/forinda/clarusjs/commit/425e9dc1bf89d13784ae287f96ee0c233f3c41cf) Thanks [@forinda](https://github.com/forinda)! - Semantic tokens no longer colour `{{ }}` or `@if` inside an HTML comment, which the compiler copies as text ([#2065](https://github.com/forinda/clarusjs/issues/2065)).

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`9bd7b93`](https://github.com/forinda/clarusjs/commit/9bd7b93ba12c01542c244bd6d35c3b7d63af213c) Thanks [@forinda](https://github.com/forinda)! - Moving a folder of components, or a Markdown page, rewrites the `@import`s that reach it (and a moved page's own relative imports), as moving one `.tscl` file already did: the server now asks to hear of folder moves, and expands each into the files it holds ([#2062](https://github.com/forinda/clarusjs/issues/2062)).

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`d07aa15`](https://github.com/forinda/clarusjs/commit/d07aa150d0d913ddc83b89678542b44e38c38097) Thanks [@forinda](https://github.com/forinda)! - A `.tscl` file outside every workspace folder (VS Code opened on a single file) is read with its own app: the nearest folder with a `package.json` gives its by-name components and aliases, instead of the server's working folder, which gave false errors such as `[(value)] on <text-field>` ([#2064](https://github.com/forinda/clarusjs/issues/2064)).

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`2f8cc1d`](https://github.com/forinda/clarusjs/commit/2f8cc1d69552fb2bba87b4a8553e70a7cf5d4097) Thanks [@forinda](https://github.com/forinda)! - Format Document in a monorepo app uses the Prettier config at the root of the trusted folder, as `prettier --write` does, instead of formatting with no config ([#2063](https://github.com/forinda/clarusjs/issues/2063)).

- [#2072](https://github.com/forinda/clarusjs/pull/2072) [`0a50df5`](https://github.com/forinda/clarusjs/commit/0a50df5ac75e37cbf8e5106f9cbabac6d0138e5e) Thanks [@forinda](https://github.com/forinda)! - A `verbatim` element's content is text to the language server, as it is to the compiler: renaming a component, or finding its references, no longer edits or lists a code sample that shows it, and semantic tokens no longer colour template syntax inside one ([#2061](https://github.com/forinda/clarusjs/issues/2061)).

## 0.12.0

### Minor Changes

- [#1886](https://github.com/forinda/clarusjs/pull/1886) [`c84517a`](https://github.com/forinda/clarusjs/commit/c84517ae07abd2c0ad98b507345f762a0c1709b6) Thanks [@forinda](https://github.com/forinda)! - `defAttrs()` takes every name a parent writes that isn't a prop, and any type.

  - **Every name passes.** `defAttrs<'input'>()` and `defAttrs()` now take every name on the parent's tag that the component doesn't declare as a prop, attribute values only (a string, a number, a boolean; `style` may be an object). Before, only the names that tag took passed, and `defAttrs()` alone took only the usual names (`id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `style`, `data-*` and `aria-*`). An object or a function is never an attribute: declare it as a prop. A spread on the tag splits the same way, key by key. Every name comes only from a parent's tag: a component loader's data never becomes an attribute, nor what a layout gets from its page; a page's own route data passes only by the usual names, as before.
  - **Any type.** The type argument is for `clarusjs check` only, and may be a tag (now any element, `defAttrs<'marquee'>()` included), an element type (`HTMLInputElement`), or your own type, written there, as an alias or imported: `defAttrs<HTMLInputElement & { subs: number }>()`. It types the parent's tag (a required member is required there) and the variable inside the component.
  - **`@attrs`**, the form without a script: `@attrs input` (or a type, or nothing), placed with `[...]="$attrs"`. The component stays stateless.
  - **In an island,** the attributes follow a parent that re-renders it with new ones, in the template and in the script.
  - The language server completes and highlights `@attrs`, and blanks it in the HTML view; `@clarusjs/content`'s `.tscl` highlighting knows it too.

  **Upgrading:** a component with `defAttrs()` that relied on a name not passing now receives it where it spreads `attrs`. Declare that name as a prop to keep it off the element.

### Patch Changes

- [#1879](https://github.com/forinda/clarusjs/pull/1879) [`98b1be7`](https://github.com/forinda/clarusjs/commit/98b1be7600e1ee86ea628d8664a15132f292961f) Thanks [@forinda](https://github.com/forinda)! - The package lists what `dist/server.js` bundles (Volar, its HTML, CSS and Emmet services, the clarusjs compiler and their dependencies) in `dist/bundled.json`: each package's name, version and license ([#897](https://github.com/forinda/clarusjs/issues/897)). The server declares no dependencies, so `npm audit` couldn't see them.

- [#1884](https://github.com/forinda/clarusjs/pull/1884) [`6b2ff66`](https://github.com/forinda/clarusjs/commit/6b2ff663173e5efcdfb66aa7f239da2f7010e5ea) Thanks [@forinda](https://github.com/forinda)! - Lint runs once per version of a file: code actions, asked for on every cursor move, and diagnostics reuse the findings while the text is the same. On a large component each request ran the whole lint again.

- [#1884](https://github.com/forinda/clarusjs/pull/1884) [`88ad801`](https://github.com/forinda/clarusjs/commit/88ad801bc4137d6f1b0a333b4ce1f49f8e53a63e) Thanks [@forinda](https://github.com/forinda)! - A template syntax error (an unclosed `@if`) is reported unless the editor says TypeScript 7 runs clarusjs's content mapper (`initializationOptions.tsMapper`, which the VS Code extension sets). Before, a tsconfig that named the mapper was enough to hide it, so in any other editor, with VS Code's own TypeScript or in an untrusted folder it showed nowhere.

- [#1884](https://github.com/forinda/clarusjs/pull/1884) [`d6115b2`](https://github.com/forinda/clarusjs/commit/d6115b2a5f0f00b1240537a93856413119a97e9c) Thanks [@forinda](https://github.com/forinda)! - Component tags complete as you type them (`<us` offers `<user-card>`), alongside the HTML elements. Over the language server protocol only the HTML elements were offered: the HTML view's answer replaced clarusjs's.

## 0.11.0

### Minor Changes

- [#1843](https://github.com/forinda/clarusjs/pull/1843) [`92a2659`](https://github.com/forinda/clarusjs/commit/92a26591fae8cfc1e31a6589b65dcdf6f8a83785) Thanks [@forinda](https://github.com/forinda)! - `@placeholder { … }` after an `@if` ([#1315](https://github.com/forinda/clarusjs/issues/1315)): the language server completes it and reads it as a block's follower, and Prettier keeps it on the `@if`'s line as it does `@else`.

## 0.10.0

### Minor Changes

- [#1794](https://github.com/forinda/clarusjs/pull/1794) [`c343dd4`](https://github.com/forinda/clarusjs/commit/c343dd41c653cf101d970112f4c570c262b609ce) Thanks [@forinda](https://github.com/forinda)! - Renaming a component's prop renames it everywhere ([#878](https://github.com/forinda/clarusjs/issues/878)): from its declaration (an `@input`, a `defProps<T>()` key, a model), a read in the component or an attribute where the component is used, the language server renames the declaration, the component's reads (`props.x`, and the local `x` where it has one) and `x="…"`, `[x]` and `[(x)]` on each of its tags, in every project of the workspace. TypeScript 7.1 refused it before. The content mapper (`clarusjs mapper`) no longer maps an input's local onto its declaration for rename, so a rename from a read can't write `heading: renamed` over `@input heading` or `const { renamed } = defProps<{ title: string }>()`; the local still hovers. A shorthand read (`{ name }`) keeps its key, `props['name']`, a quoted key and a `defProps()` default's key follow the prop, strings, regular expressions and template text keep the old name, and a name the component declares again (a parameter, an `@for` item) declines the rename.

### Patch Changes

- [#1793](https://github.com/forinda/clarusjs/pull/1793) [`27c7313`](https://github.com/forinda/clarusjs/commit/27c7313f28f94901f8b8766840ef35cc2b8ba5e7) Thanks [@forinda](https://github.com/forinda)! - The editor finds components as the app does in two more setups ([#879](https://github.com/forinda/clarusjs/issues/879)). A monorepo opened at its root: each app inside it (a folder with a package.json and a src folder) is a project of its own, so its components by name, its `.clarusjs/components.json` and its clarusjs are found, with no false errors. A fresh clone, before the dev server or `clarusjs check` has written `.clarusjs/components.json`: the app's dependencies that describe their components in their package.json are used, in the language server and the TypeScript content mapper. An app also gets the clarusjs, Prettier and `@clarusjs/prettier-plugin` its monorepo hoisted (inside the trusted folder only), Find References reaches every app that imports a shared component, and an app inside an app is a project of its own. A library's components folder or `.tscl` file that links outside its package isn't read.

- [#1790](https://github.com/forinda/clarusjs/pull/1790) [`86c5c37`](https://github.com/forinda/clarusjs/commit/86c5c378709316e58569fcd77ed5d508e273ef89) Thanks [@forinda](https://github.com/forinda)! - **Breaking:** a component with several root elements is a compile error, no longer a warning ([#810](https://github.com/forinda/clarusjs/issues/810), warned about since 0.25): several elements at the top, a root `<fragment>`, an `@for` or `@await` at the top, a lone `<slot />` or text. Pages, layouts and whole `<html>` documents are exempt, as before. `clarusjs migrate --write` (or `clarusjs check --fix`) wraps them in a `<div>`; pick the element that fits.

  The `one-root` lint rule is an error by default to match, and `clarusjs check` and the language server report the compile error once, as that rule's, with its quick fix.

## 0.9.1

### Patch Changes

- [#1772](https://github.com/forinda/clarusjs/pull/1772) [`95db4e0`](https://github.com/forinda/clarusjs/commit/95db4e0d5d897e269091d245848025f0966e8032) Thanks [@forinda](https://github.com/forinda)! - A component's kebab-case tag is coloured as a component, and a default import of a `.tscl` file in `<script>` is indexed as `@import` is: its tags are coloured, hovered, followed and renamed, and its path follows file moves and is completed.

- [#1774](https://github.com/forinda/clarusjs/pull/1774) [`3216059`](https://github.com/forinda/clarusjs/commit/3216059f6ae959c014123463534e2b1554312bd3) Thanks [@forinda](https://github.com/forinda)! - A folder layout's own top-level `@slot('x')` fills are checked against the layouts around it, as the build checks them: a fill naming a slot none of them has is reported in the editor ([#1746](https://github.com/forinda/clarusjs/issues/1746)).

## 0.9.0

### Minor Changes

- [#1669](https://github.com/forinda/clarusjs/pull/1669) [`016f957`](https://github.com/forinda/clarusjs/commit/016f9575226907f9a656083de8ae6aa6c6ffe822) Thanks [@forinda](https://github.com/forinda)! - Folding ranges for the template's blocks (`@if`, `@else`, `@for`, `@empty`, `@await`, `@then`, `@catch`, `@slot`, `@transition`) and `{{-- --}}` comments ([#879](https://github.com/forinda/clarusjs/issues/879)), alongside the HTML service's folding of tags.

## 0.8.4

### Patch Changes

- [#1590](https://github.com/forinda/clarusjs/pull/1590) [`3830417`](https://github.com/forinda/clarusjs/commit/3830417781cf5fb1f6a777def779516995a9b567) Thanks [@forinda](https://github.com/forinda)! - Semantic tokens no longer stop at a `{{` that isn't closed yet ([#880](https://github.com/forinda/clarusjs/issues/880)): while a hole is being typed, the rest of the file keeps its colouring (a later `<script>` or `<style>` body stays code, an `@import` stays a directive), and many unclosed `{{` no longer slow it down.

## 0.8.3

### Patch Changes

- [#1450](https://github.com/forinda/clarusjs/pull/1450) [`52b51f1`](https://github.com/forinda/clarusjs/commit/52b51f15e02a9414486eb142c9bbec41056b6655) Thanks [@forinda](https://github.com/forinda)! - Components used by name (no `@import`) no longer produce ranges at character -1: moving or renaming a `.tscl` file no longer writes an edit at -1 (which could corrupt the file), Find All References on a by-name tag lists its tags in every file that uses it, and a cursor at the start of a file is no longer taken for a by-name component's import name. Renaming a by-name tag is refused, as its name comes from its file. A tag that a file's explicit import names in kebab case (`@import InfoBox …` → `<info-box>`) is that import's, not a by-name component's of the same name, as the compiler resolves it.

- [#1451](https://github.com/forinda/clarusjs/pull/1451) [`38d54b2`](https://github.com/forinda/clarusjs/commit/38d54b2447dcedde48bb01589f3f1fa26ae0d5f3) Thanks [@forinda](https://github.com/forinda)! - `@transition`, `@event`, `@context`, `@layout` and `@extends` get semantic tokens (keywords), so editors without the TextMate grammar colour them. The HTML view now blanks those directive lines and a `@transition` head and its closing brace, as it does for the other directives and blocks. `@transition { … }` without arguments (or `@transition{`) keeps its body in the HTML view. A directive-like line inside an element or block stays text, as the compiler reads it, and a comment in a directive (`@event change: string /* don't */`) no longer hides the rest of the file from HTML features.

- [#1532](https://github.com/forinda/clarusjs/pull/1532) [`fba287c`](https://github.com/forinda/clarusjs/commit/fba287c9bdd8dc1b797564354939a9922b2464da) Thanks [@forinda](https://github.com/forinda)! - A component that declares a `class` or `style` prop now gets a warning at the name (in the build, `clarusjs check` and the editor): a parent's `class="…"` or `style="…"` on the component's tag goes to its root element, never to that prop, so it is set only by page or island props. Name it for what it means (`tone`, `variant`). The editor no longer offers `[class]` or `[style]` completions for such a prop ([#1475](https://github.com/forinda/clarusjs/issues/1475)).

- [#1521](https://github.com/forinda/clarusjs/pull/1521) [`869993e`](https://github.com/forinda/clarusjs/commit/869993ea35fd093152e5e007649d5239a2594c48) Thanks [@forinda](https://github.com/forinda)! - Typing `@` in a template now offers `@event`, `@layout`, `@extends` and `@transition` too ([#1452](https://github.com/forinda/clarusjs/issues/1452)).

- [#1521](https://github.com/forinda/clarusjs/pull/1521) [`e17bd05`](https://github.com/forinda/clarusjs/commit/e17bd05f114654fcfab900c430c435bdc6052879) Thanks [@forinda](https://github.com/forinda)! - The components a template can use by name are worked out once, not on every request for every file: `.clarusjs/components.json` is read and the name index built again only when a `.tscl` file is added or removed, or when `components.json`, a `tsconfig.json` or a `jsconfig.json` changes. Find All References on a component used by name no longer reads `components.json` once per file ([#1453](https://github.com/forinda/clarusjs/issues/1453)).

## 0.8.2

### Patch Changes

- [#1290](https://github.com/forinda/clarusjs/pull/1290) [`4ac992f`](https://github.com/forinda/clarusjs/commit/4ac992fd48128b8d4ba11b731fed10474ced6665) Thanks [@forinda](https://github.com/forinda)! - A page's top-level `@slot('x') { … }` fill for a slot of its folder layout (`+layout.tscl` in its folder or above) no longer shows "@slot only works directly inside a component tag": the server checks a page's fills against its folder layouts, as the build and `clarusjs check` do. An island page (one with its own script) still can't fill its layouts' slots: the editor now shows that error instead. Config layouts (the plugin's `layouts` option) aren't read, as the editor doesn't load the Vite config.

- [#1088](https://github.com/forinda/clarusjs/pull/1088) [`da6f3fe`](https://github.com/forinda/clarusjs/commit/da6f3fee004dac1caf6c766023fd1972d38398ba) Thanks [@forinda](https://github.com/forinda)! - `[x]` completions are named for what they set: an attribute binding (saying what `true`, `false` and `null` do) unless the compiler sets a DOM property (`[selected]` on `<option>`, `[muted]`, `[indeterminate]`, `[srcObject]`, a custom element's object or function). Static `role` and `aria-*` values complete from ARIA 1.3, including the roles the HTML data lacks.

## 0.8.1

### Patch Changes

- [#939](https://github.com/forinda/clarusjs/pull/939) [`61b27f9`](https://github.com/forinda/clarusjs/commit/61b27f998899925ac38c97ec773db358710abfef) Thanks [@forinda](https://github.com/forinda)! - Scanning a `.tscl` file stays linear with unclosed `{{` in attribute values and unclosed `@if (` conditions: each was scanned to the end of the file, so a file with thousands of them took seconds per keystroke (and at startup). A hole now ends with its attribute value, and a condition with its line once it runs past 1,024 characters.

- [#816](https://github.com/forinda/clarusjs/pull/816) [`5d09531`](https://github.com/forinda/clarusjs/commit/5d0953131cd18bc45406817dd231a6fd24a397bb) Thanks [@forinda](https://github.com/forinda)! - Language server: a compile warning that a lint rule also reports at the same place (`one-root`) is shown once, as the lint finding with its quick fix. Theme: the page head and the contents part have one root, as components now must ([#810](https://github.com/forinda/clarusjs/issues/810)).

- [#1022](https://github.com/forinda/clarusjs/pull/1022) [`5b567e4`](https://github.com/forinda/clarusjs/commit/5b567e434b6c06e87bdcf12a77202643e3353200) Thanks [@forinda](https://github.com/forinda)! - Hovering a component's event shows `name: Type`, as an input's hover does, instead of an `@event` line, so components declared with `defEvents()` read in their own form. The `h()` JSDoc example declares its page's input with `defProps()`.

## 0.8.0

### Minor Changes

- [#793](https://github.com/forinda/clarusjs/pull/793) [`141f79a`](https://github.com/forinda/clarusjs/commit/141f79ad878c2b2a8c985ed1678099236942a77a) Thanks [@forinda](https://github.com/forinda)! - A component's description shows when you hover its tag and in tag completion: the `{{-- … --}}` comment its file opens with (before any other content), without its markers and common indentation. A component with props showed only where it came from and its props; one without showed "No inputs." and nothing else.

### Patch Changes

- [#792](https://github.com/forinda/clarusjs/pull/792) [`94f1795`](https://github.com/forinda/clarusjs/commit/94f1795ff506034cf0547693e904513cc7a28533) Thanks [@forinda](https://github.com/forinda)! - The editor's template diagnostics know the components used by name without an `@import`: the app's own in `src/components/` and `src/layouts/`, and libraries' from `.clarusjs/components.json`. Without them, `<ui-field [(value)]="…">` was checked as an HTML element and showed "[(value)] on <ui-field>: an element binds two ways only with [(value)] (input, select, textarea) or [(checked)]", an error `clarusjs check` and the build don't give.

## 0.7.2

### Patch Changes

- [#711](https://github.com/forinda/clarusjs/pull/711) [`32a4c7c`](https://github.com/forinda/clarusjs/commit/32a4c7c808a5995fe9663d313d52c008d66a5b82) Thanks [@forinda](https://github.com/forinda)! - Hover on a component's prop shows its doc comment (`/** … */` before it), and a prop declared optional without a default (`props<{ note?: string }>()`) shows as optional.

## 0.7.1

### Patch Changes

- [#615](https://github.com/forinda/clarusjs/pull/615) [`80d54da`](https://github.com/forinda/clarusjs/commit/80d54da684eea571c110e103da712b0813b0b38f) Thanks [@forinda](https://github.com/forinda)! - An @imported component answers to its name in kebab case: `@import uiButton` or `@import UiButton` is `<ui-button>` too (before, `<ui-button>` silently rendered as a plain element). Only hyphenated forms: a one-word import such as `Button` never takes `<button>`. The language server's hover, go to definition, references and rename follow, keeping each tag in the case it was written.

## 0.7.0

### Minor Changes

- [#513](https://github.com/forinda/clarusjs/pull/513) [`2cb2c58`](https://github.com/forinda/clarusjs/commit/2cb2c5812318916cd72a5da13668f684418f83fa) Thanks [@forinda](https://github.com/forinda)! - Components from libraries. List installed component libraries, `clarusjs({ components: { libraries: ['@clarusjs/ui-primitives'] } })` (or `{ from, prefix }` for your own prefix), and their components work by name without `@import`: `<ui-tabs>`, `<ui-tab-list>`. A library describes itself in its package.json, `"clarusjs": { "components": "./src", "prefix": "ui" }`, and each component is imported as `<package>/<file>`. An `@import` wins, then your own components, then libraries; a name two libraries share is an error naming both. The dev server, builds and `clarusjs check` write the names and the configured `components.dirs` to `.clarusjs/components.json`, which the language server and the TypeScript content mapper read. `@clarusjs/ui-primitives` describes itself with the `ui` prefix.

- [#512](https://github.com/forinda/clarusjs/pull/512) [`3b770b3`](https://github.com/forinda/clarusjs/commit/3b770b3a142b5067ab8aa04d028aff6e750ce894) Thanks [@forinda](https://github.com/forinda)! - Lint fixes. A finding may carry a `fix` (`{ start, end, text }`); `one-root`'s wraps the component's top level in `<fragment>`, which renders the same HTML (a root `<fragment>` now renders like its children written at the top level: whitespace-only text between them is dropped, and so is the line break right after `<fragment>`). A `<script>`, `<style>` or declaration (`@input`, any `@import`, `@event`…) between the roots moves above them first, in order: wrapped, it would no longer be the component's, and at the top level its place doesn't matter. `clarusjs check --fix` writes fixes to the `.tscl` files before checking (with `--json`, the files it rewrote are listed on stderr), `applyFixes(source, messages)` from `clarusjs/compiler` applies them in code, ESLint's `--fix` applies them through `clarusjs/template`, and the language server offers each as a quick fix. A project's own rules can pass a fix as `report(start, message, fix)`.

## 0.6.0

### Minor Changes

- [#470](https://github.com/forinda/clarusjs/pull/470) [`7e8c056`](https://github.com/forinda/clarusjs/commit/7e8c05654d6474e125b71b29ce4a6a19b9eb0f2a) Thanks [@forinda](https://github.com/forinda)! - Components used by name ([#458](https://github.com/forinda/clarusjs/issues/458)): completed as tags, with their inputs, hover and go to definition, without an `@import`.

- [#474](https://github.com/forinda/clarusjs/pull/474) [`c0d028f`](https://github.com/forinda/clarusjs/commit/c0d028fc70e8c11c4d98ce9f6b32c6ff2699d755) Thanks [@forinda](https://github.com/forinda)! - `@event` ([#442](https://github.com/forinda/clarusjs/issues/442)): the language server completes and hovers a component's events with their value types; Prettier keeps `@event` and `@layout none` lines as directives (an object type on them no longer breaks formatting).

- [#450](https://github.com/forinda/clarusjs/pull/450) [`12588c2`](https://github.com/forinda/clarusjs/commit/12588c21b2c4bc9f0a4d10a2d54ac2f74f8407cd) Thanks [@forinda](https://github.com/forinda)! - Hover on a component's attribute (`[title]`, `title="…"`, `[(open)]`, `(rate)`) shows the input or model as the component declares it, whole type and default, or the event it sends, without needing TypeScript.

## 0.5.0

### Minor Changes

- [#438](https://github.com/forinda/clarusjs/pull/438) [`e78455e`](https://github.com/forinda/clarusjs/commit/e78455e2518ff3a9cfacb7b02aeb814764c00ef0) Thanks [@forinda](https://github.com/forinda)! - `@await`, `@then` and `@catch` blocks ([#430](https://github.com/forinda/clarusjs/issues/430)): the Prettier plugin lays them out like `@if` / `@else` (headers kept as written), the language server hides them from the HTML service and completes the keywords, and the ESLint plugin reads their expressions.

## 0.4.0

### Minor Changes

- [#387](https://github.com/forinda/clarusjs/pull/387) [`77853de`](https://github.com/forinda/clarusjs/commit/77853decd380c972d094bdb871f90f4479029548) Thanks [@forinda](https://github.com/forinda)! - Built-in icons: `<icon name="lucide:rocket" />` renders an inline SVG at build time from any Iconify set the project installs (`pnpm add -D @iconify-json/lucide`), with no JavaScript. It's 1em high with its width in proportion, takes the text colour, and is `aria-hidden` unless labelled. The name must be static; a missing set or icon is an error at `file:line:col` with the closest names, in the build, `clarusjs check` and the editor. The editor completes sets and icon names and previews an icon on hover; the MCP `compile` tool resolves icons too. New `clarusjs/icons` (Node only) reads the sets; `CompileOptions.icon` passes them to the compiler.

## 0.3.0

### Minor Changes

- [#337](https://github.com/forinda/clarusjs/pull/337) [`aa69dae`](https://github.com/forinda/clarusjs/commit/aa69dae9a04403747a334a3c4b8f87985842a4f7) Thanks [@forinda](https://github.com/forinda)! - Template lint in `clarusjs check`: `unused-input`, `unused-import`, `img-alt`, `label-field` and `accessible-name`, reported as warnings at `file:line:col` (the exit code changes only with `--strict`, or a rule set to `'error'`). Set levels with the plugin's `lint` option, skip one place with `{{-- clarusjs-ignore rule --}}`, and add your own rules with `lintRules` (`lint()`, `lintRules` and `LintRuleDef` are exported from `clarusjs/compiler`). Every diagnostic now has a `severity`, also in `--json`. The language server shows the built-in rules' findings as warnings.

## 0.2.0

### Minor Changes

- [#306](https://github.com/forinda/clarusjs/pull/306) [`13dc4d5`](https://github.com/forinda/clarusjs/commit/13dc4d5678e1153c0cd397d13ffa58b9e7ae9db0) Thanks [@forinda](https://github.com/forinda)! - Format Document formats `.tscl` files with the project's Prettier and `@clarusjs/prettier-plugin` (trusted workspaces, both installed). Also fixes the server exiting at startup when an editor opens workspace folders without supporting folder-change notifications.

## 0.1.0

### Minor Changes

- [#273](https://github.com/forinda/clarusjs/pull/273) [`6c86ee9`](https://github.com/forinda/clarusjs/commit/6c86ee9b9a77f16cc8516031349f632151a79e94) Thanks [@forinda](https://github.com/forinda)! - Components in templates: completion of the file's imported components as tags, and of their inputs (`[title]`), models (`[(open)]`) and events (`(rate)`) as bindings; hover on a component tag (where it comes from, its inputs with whole types, multi-line ones too, its models and events); go to definition from a tag or its `@import` specifier. Also directives (`@if`, `@import`…), `@import` paths, and the binding forms of HTML attributes (`[disabled]`, `(click)`, `[(value)]` on fields, `[value]` on `textarea` and `select`) through the HTML service.

- [#275](https://github.com/forinda/clarusjs/pull/275) [`2904110`](https://github.com/forinda/clarusjs/commit/29041104d87e5a755b76d94377b2cfce0e7f6214) Thanks [@forinda](https://github.com/forinda)! - References and renames for components: Find All References lists a component's tags in every file that imports it (whatever name each gives it); renaming a tag or its import name renames it in that file; renaming or moving a `.tscl` file rewrites every `@import` that points to it (relative specifiers recomputed, `~/` kept as `~/`, Markdown pages included) and the moved file's own relative imports.

- [#274](https://github.com/forinda/clarusjs/pull/274) [`0a4810b`](https://github.com/forinda/clarusjs/commit/0a4810b731a1959f02c96b2c5a3bdcd21c7dba36) Thanks [@forinda](https://github.com/forinda)! - Semantic tokens for the template syntax: directives and block keywords, `{{-- comments --}}`, `{{ }}` delimiters, binding punctuation and names (`[title]`, `(click)`, `[(open)]`), and component tags, so editors without the TextMate grammar (Neovim, Helix, Zed) colour templates.

- [#272](https://github.com/forinda/clarusjs/pull/272) [`b1c6702`](https://github.com/forinda/clarusjs/commit/b1c67022be463fad81202e9cd7bd1b302197ed24) Thanks [@forinda](https://github.com/forinda)! - The clarusjs language server, `clarusjs-ls` (`--stdio`, or `--node-ipc`): `.tscl` templates in any editor. This first version reports the compiler's template errors as you type (syntax errors are left to the TypeScript 7.1 content mapper when a project runs it), and gives HTML, CSS and Emmet in templates through Volar's services. In a trusted workspace (`initializationOptions: { trusted: true }`) it uses the project's own `clarusjs` when that has `compile` and `parse`; otherwise the compiler bundled with it. The package has no dependencies: everything is bundled.

### Patch Changes

- [#271](https://github.com/forinda/clarusjs/pull/271) [`b608db7`](https://github.com/forinda/clarusjs/commit/b608db72c6314c0f97a491b3545efc5bedb5ae75) Thanks [@forinda](https://github.com/forinda)! - Fixes from review:
  - Completion no longer hangs on a lone `<`.
  - Tags are found as the compiler reads them: never inside script/style bodies, comments, attribute values or Markdown code samples. Renames and references touch only real tags.
  - A `<` inside a quoted value isn't a tag, and single-quoted values count as values.
  - `@import` lines in `{{-- --}}` comments are ignored.
  - Import aliases resolve with the build's own rules: the most specific alias first, `baseUrl`, and `jsconfig.json`. A changed config re-resolves imports already indexed, and an unreadable file no longer stops indexing.
  - Tokens follow quotes and jump over script and style bodies. Holes with nested braces and multi-line generic `@input` types are read whole.
  - Completing in the middle of a tag name replaces the whole name, and import path completions use `/` on Windows.
  - Moving files updates importers in every workspace folder, and the batch handler is the only one. A changed file that is open in the editor keeps its unsaved text in the index.

- [#278](https://github.com/forinda/clarusjs/pull/278) [`fe998c7`](https://github.com/forinda/clarusjs/commit/fe998c7499bd7cb570248c13bc9ed9de6bb2bf85) Thanks [@forinda](https://github.com/forinda)! - Fixes from review:
  - Moving several `.tscl` files at once updates their imports in one edit set, from their final places (no overlapping edits; two moved files that import each other stay linked).
  - A file closed without saving goes back to its text on disk, so later renames and references aren't built from discarded edits.
  - The deepest workspace folder holding a file is its project; folders added later are indexed; indexing no longer holds up the editor's start.
  - No template completions or colours inside `<script>` and `<style>`; `@import` lines in Markdown code fences are examples, not imports.
  - Block keywords are read as the compiler reads them (an email's `@if.com` isn't a block; `@else`/`@empty` only follow a block), and a `}` inside an element is text.
  - A `>` inside a binding value no longer stops attribute completion; `/`-rooted specifiers stay `/`-rooted on a move, and a `~/` one leaving `src` becomes relative.
  - Faster: unchanged text isn't parsed again, tsconfig lookups are cached, positions are computed once per text.
  - The package no longer declares an `exports` entry: it's the `clarusjs-ls` command.

- [#280](https://github.com/forinda/clarusjs/pull/280) [`bcbda7d`](https://github.com/forinda/clarusjs/commit/bcbda7da92db7c10d823949d5f4fc8c2d2049cad) Thanks [@forinda](https://github.com/forinda)! - The language server shows compiler warnings (such as a plain `<style>`, now global) as warnings at their place. The theme's callout uses `<style scoped>`.
