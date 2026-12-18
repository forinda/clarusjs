# @clarusjs/devtools

## 0.4.0

### Minor Changes

- [#1697](https://github.com/forinda/clarusjs/pull/1697) [`0458ab3`](https://github.com/forinda/clarusjs/commit/0458ab39ec7c3d9084717826c0be113908c4a762) Thanks [@forinda](https://github.com/forinda)! - Devtools has a Plugins tab: each clarusjs plugin's adapter, build steps, extended options, the keys it provides (server `app`, `useLocals()`, browser `app`) and its env contract's variables, each set, missing or invalid. Keys and states only, never values. It reads the clarusjs plugin's new `api.devtools.plugins()` (experimental).

### Patch Changes

- Updated dependencies [[`0458ab3`](https://github.com/forinda/clarusjs/commit/0458ab39ec7c3d9084717826c0be113908c4a762), [`81c4613`](https://github.com/forinda/clarusjs/commit/81c461322a7c9ee2a8d091cdc8326fedacc3d97f), [`bbf1bbd`](https://github.com/forinda/clarusjs/commit/bbf1bbd01a4e1090ed00b0217d53e8ef24885383), [`77ffdd2`](https://github.com/forinda/clarusjs/commit/77ffdd25472516bc27c8716f7cd83b54bf36ff2d), [`1860ac7`](https://github.com/forinda/clarusjs/commit/1860ac7ca8a6794ec6806388b9f4a52290ddf8ff), [`12429dd`](https://github.com/forinda/clarusjs/commit/12429ddea83c4e54bb47f3e1bcd0d22c41363560), [`e10af24`](https://github.com/forinda/clarusjs/commit/e10af2424110b0f30c113665735cbc8b60064cb7)]:
  - clarusjs@0.34.0

## 0.3.0

### Minor Changes

- [#1680](https://github.com/forinda/clarusjs/pull/1680) [`3363ffd`](https://github.com/forinda/clarusjs/commit/3363ffd7363c28702815fc6cba288e4197fe04c2) Thanks [@forinda](https://github.com/forinda)! - With Vite DevTools, the dock gets a "Pick a component" button: it turns on the page's picker, and a click on the page opens the clarusjs panel on that component, even when the panel hadn't opened yet or showed another tab. The clarusjs entry shows the error count from the last diagnostics as a red badge.

- [#1682](https://github.com/forinda/clarusjs/pull/1682) [`e6fd3fc`](https://github.com/forinda/clarusjs/commit/e6fd3fc8aac10829865b7c5f870615b797205ef5) Thanks [@forinda](https://github.com/forinda)! - A Head and SEO tab: the page's head checked the way search engines and social sites read it (title and its length, description, canonical, `og:image` as a full URL, `og:title`, `lang`, `robots`, JSON-LD), with a preview of its search result and social card.

- [#1681](https://github.com/forinda/clarusjs/pull/1681) [`e118e10`](https://github.com/forinda/clarusjs/commit/e118e10c19b83643f67c6cf4a8bc664f1f1d151c) Thanks [@forinda](https://github.com/forinda)! - The panel's new look, from the approved design: an icon rail of tabs (↑ ↓ move between them, each name shown on hover), a header naming the tab shown, and the error count from the last check on the Diagnostics icon. In a wide panel (the Vite DevTools dock), the Page tab shows the component list and the selected component side by side.

## 0.2.0

### Minor Changes

- [#1677](https://github.com/forinda/clarusjs/pull/1677) [`6e855b2`](https://github.com/forinda/clarusjs/commit/6e855b2a9dd0094bbdf52d9eba05db3c91a429f3) Thanks [@forinda](https://github.com/forinda)! - With Vite DevTools in the app (`devtools: { enabled: true }`, `@vitejs/devtools`), the clarusjs devtools are an entry in its dock instead of a button of their own: the entry opens the same panel, and the picker and Page tab work as before. Without Vite DevTools nothing changes.

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`2bb844d`](https://github.com/forinda/clarusjs/commit/2bb844d0b52252ee2c254acd639ee1a25d581c2d) Thanks [@forinda](https://github.com/forinda)! - The endpoint runner shows the request as code in two tabs, `fetch` and `curl` (the whole URL), each with its own Copy button, kept in step with the form; a Run button beside the tabs sends it. Reset is now "Reset to the schema's defaults". The body is prefilled from the schema's defaults, and a string by its format: a date-time as the current time, a date as today, an email, a URL or a UUID that passes. Shared headers, kept across reloads, go with every endpoint's request under its own.

### Patch Changes

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`e2a8a37`](https://github.com/forinda/clarusjs/commit/e2a8a37ffd0b6605e59c69d3eb33e3c5cd0a49a7) Thanks [@forinda](https://github.com/forinda)! - The devtools button and the panel's header show the clarusjs logo in place of the "cl" lettering.

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`030e9af`](https://github.com/forinda/clarusjs/commit/030e9afff6938d962bc5cf352862b4c99ef08d90) Thanks [@forinda](https://github.com/forinda)! - The endpoint runner keeps working when browser storage is blocked. An endpoint's own header replaces a shared one whatever the case of its name. Copy as curl sends the body as typed with `--data-raw` (a body starting with `@` is no longer read from a file) and uses `--head` for HEAD; both copies keep the body exactly as typed, so large numbers aren't rounded. The copy names the shared headers it includes.

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`1169873`](https://github.com/forinda/clarusjs/commit/1169873ae92b6defb0bd8699f8c078c24a1d1316) Thanks [@forinda](https://github.com/forinda)! - The READMEs are laid out for reading: the clarusjs logo, links and a screenshot up top, then install and a first example, then a section per topic, tokens and parts in tables with their defaults, and code blocks for what you copy.
- Updated dependencies [[`464821c`](https://github.com/forinda/clarusjs/commit/464821c9f52f8ab2274fe4a32006744c0bb87cb3), [`159c784`](https://github.com/forinda/clarusjs/commit/159c78416616bb8e39db65d14793094474b4804a), [`e22a535`](https://github.com/forinda/clarusjs/commit/e22a5356352cc1fd9e26393f47cdbb5cb6d98d19), [`500661e`](https://github.com/forinda/clarusjs/commit/500661e18833ab590d5f027876b7364a20f1957e), [`519eb84`](https://github.com/forinda/clarusjs/commit/519eb84732838a4bd9a1692010a0622769dc59fe), [`371d7ae`](https://github.com/forinda/clarusjs/commit/371d7aede04c4e05d73d9624101c32e360de4df7), [`5e35e94`](https://github.com/forinda/clarusjs/commit/5e35e94663d00843a66742c07290a2a3d08631b6), [`d369720`](https://github.com/forinda/clarusjs/commit/d3697208f6ab814c8a1e1f2270031ed821f7d8cf), [`13e64dd`](https://github.com/forinda/clarusjs/commit/13e64ddf554c59fb3db26ae2e3856b4f1f75782f), [`6615c45`](https://github.com/forinda/clarusjs/commit/6615c45d1a2b96c109d392ce2a0938fd611666c6), [`2bb844d`](https://github.com/forinda/clarusjs/commit/2bb844d0b52252ee2c254acd639ee1a25d581c2d), [`70a953d`](https://github.com/forinda/clarusjs/commit/70a953dcf1f1f8a23eca76beac0c3deaf0ce1efe), [`17298db`](https://github.com/forinda/clarusjs/commit/17298dbeb05ef94546be740db643b4a650ddade8), [`5f80527`](https://github.com/forinda/clarusjs/commit/5f80527db27ab8b2345d401de24b6cadc6bf3f27)]:
  - clarusjs@0.33.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`756d9ae`](https://github.com/forinda/clarusjs/commit/756d9aed84d1c2aaebd936f0db78ff5817b1967a), [`48ca3b1`](https://github.com/forinda/clarusjs/commit/48ca3b190ac08e249b57726ff779e7830d2d05f1), [`34a8f16`](https://github.com/forinda/clarusjs/commit/34a8f162a3937fc8e2611f8792101755492fa4e7), [`31c53fe`](https://github.com/forinda/clarusjs/commit/31c53fe6b88684bb5f0d723d26115bd63a1b8526), [`8eb8a76`](https://github.com/forinda/clarusjs/commit/8eb8a76c9827024976d54f690e4bd4b5d81a6720), [`fc94fbd`](https://github.com/forinda/clarusjs/commit/fc94fbd778d9de467e173ff10f416028b74e1f40), [`756d9ae`](https://github.com/forinda/clarusjs/commit/756d9aed84d1c2aaebd936f0db78ff5817b1967a), [`dd89a85`](https://github.com/forinda/clarusjs/commit/dd89a85402fd1b5986db2ddcc645ae31465d4d85), [`a620ab6`](https://github.com/forinda/clarusjs/commit/a620ab6140450eb1a88401632e3095aee30f78ab), [`03d5ca6`](https://github.com/forinda/clarusjs/commit/03d5ca6539c6e4906b5d36625eee7fab145a6831), [`7a11f68`](https://github.com/forinda/clarusjs/commit/7a11f6819368dd6ed8ecaab1c315226d5a7822e4), [`da7e19a`](https://github.com/forinda/clarusjs/commit/da7e19a5970580f784bed77581fd90430f12bd9e), [`1ded070`](https://github.com/forinda/clarusjs/commit/1ded070f3930282f1b52d05ecbf5f06252c4e7df), [`82bb561`](https://github.com/forinda/clarusjs/commit/82bb5618bd3d6399ff33b6a6a330403219000e15), [`8379871`](https://github.com/forinda/clarusjs/commit/83798718c0d6070194e2221204fb79a1b295b187), [`5879fc7`](https://github.com/forinda/clarusjs/commit/5879fc7ca546c7b13ff3e04362b3d663302ca0e5)]:
  - clarusjs@0.32.0

## 0.1.0

### Minor Changes

- [#1657](https://github.com/forinda/clarusjs/pull/1657) [`92e2ba7`](https://github.com/forinda/clarusjs/commit/92e2ba743d04811bc3e68b34a9b07acc400b7006) Thanks [@forinda](https://github.com/forinda)! - New package `@clarusjs/devtools` ([#1650](https://github.com/forinda/clarusjs/issues/1650)): a Vite plugin, `clarusjsDevtools()`, placed after `clarusjs()`, for `vite dev` only. This first version lays the foundation the inspector and panel build on ([#1647](https://github.com/forinda/clarusjs/issues/1647)):

  - `clarusjs`'s plugin exposes `api.devtools`, which lists each page and endpoint with its mode, params, layouts, guards, loaders, methods and the islands it may ship. It also matches a URL to its route, as the server does (pages first), and maps each component's scope id to its file.
  - The devtools plugin answers those requests over Vite's HMR channel. It refuses anything else, and every path it returns is from the project root.
  - The dev server adds the devtools client to each page only when the plugin is present. Nothing of it reaches a build.

- [#1660](https://github.com/forinda/clarusjs/pull/1660) [`49371f9`](https://github.com/forinda/clarusjs/commit/49371f980fba1ba4f2e6cbe3bbabb57fc7901509) Thanks [@forinda](https://github.com/forinda)! - The devtools panel ([#1653](https://github.com/forinda/clarusjs/issues/1653)): the drawer becomes a panel beside the page, with Page, Routes and Diagnostics tabs. Page is the component tree and details, now with why each island is one ([#1654](https://github.com/forinda/clarusjs/issues/1654)). Routes lists every page and endpoint with where each part runs, and opens a route with its params filled from `entries()`. Diagnostics runs `clarusjs check` on the dev server, and again after each save unless switched off. The panel follows the OS light or dark theme, with switches for toggles, a searchable combobox for paths, and search over the component and route lists. The panel is a clarusjs app built into the package and served at `/__clarusjs/devtools/`; `api.devtools` gains `suggest()`, `why()` and `diagnostics()` for it. Dev only: nothing reaches a build.

- [#1659](https://github.com/forinda/clarusjs/pull/1659) [`cf91f4a`](https://github.com/forinda/clarusjs/commit/cf91f4addaadbce68a5c3e91dbadfe52f9027022) Thanks [@forinda](https://github.com/forinda)! - Devtools in the page ([#1651](https://github.com/forinda/clarusjs/issues/1651), [#1652](https://github.com/forinda/clarusjs/issues/1652)): a draggable button (or Alt+Shift+D) opens a drawer with the components and islands on the page as a tree. Islands show their attach mode, status, props, server state, live state and their size in the last build. **Pick** names the component under the pointer, selects it on click, and opens its file in the editor on Alt-click. It is read from the page's HTML alone, in a shadow root, with no change to the runtime.

- [#1661](https://github.com/forinda/clarusjs/pull/1661) [`1cec4dc`](https://github.com/forinda/clarusjs/commit/1cec4dc5bba1c3f961b36c369ed0bc6374a8104e) Thanks [@forinda](https://github.com/forinda)! - The endpoint runner and the request tracer ([#1656](https://github.com/forinda/clarusjs/issues/1656)). In the Routes tab, an endpoint gets a request form prefilled from its `defineHandler()` schemas. Send it to see the status, time, who answered, each step, the headers, the body, and a 400's issues listed by path. The last request is kept per endpoint, and **Copy as fetch** copies it as code. A new Requests tab lists the dev server's last requests, live, with who answered each one (`handle()`, a guard, a `load()`, an endpoint or the render) and each step's time. The element picker now names what is under the pointer as soon as it turns on.

### Patch Changes

- Updated dependencies [[`9176fa8`](https://github.com/forinda/clarusjs/commit/9176fa8215472bd18122e55b1f2f68db134e467f), [`92e2ba7`](https://github.com/forinda/clarusjs/commit/92e2ba743d04811bc3e68b34a9b07acc400b7006), [`49371f9`](https://github.com/forinda/clarusjs/commit/49371f980fba1ba4f2e6cbe3bbabb57fc7901509), [`20a6b69`](https://github.com/forinda/clarusjs/commit/20a6b692c898fd2333c8cf4c88cc4f6a6590d85c), [`cec25f7`](https://github.com/forinda/clarusjs/commit/cec25f7e9db4050f9ebdde3df71a5e9c9ce3dd6b), [`bda0e42`](https://github.com/forinda/clarusjs/commit/bda0e4285c7ce522d3bc16ed831759a7558067a3), [`03b5a64`](https://github.com/forinda/clarusjs/commit/03b5a64825be1313da0d062417f2d5e53a87e87a)]:
  - clarusjs@0.31.0
