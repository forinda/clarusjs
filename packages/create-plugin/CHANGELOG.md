# @clarusjs/create-plugin

## 0.2.2

### Patch Changes

- [#2255](https://github.com/forinda/clarusjs/pull/2255) [`d07e3f3`](https://github.com/forinda/clarusjs/commit/d07e3f3227f3ae1d1d20d73fafc21246db11c38e) Thanks [@forinda](https://github.com/forinda)! - The CLIs answer `--help` and `--version` first: `pnpm create @clarusjs/plugin --help` wrote a package folder named `clarusjs---help`, and now also refuses an unknown option or a second name; `clarusjs-ai --version` said "unknown option"; `clarusjs-docs-versions --help` said "no versions.json" ([#2249](https://github.com/forinda/clarusjs/issues/2249)).

- [#2255](https://github.com/forinda/clarusjs/pull/2255) [`ca11073`](https://github.com/forinda/clarusjs/commit/ca110731670589bd1203a81741713b865708bf53) Thanks [@forinda](https://github.com/forinda)! - Peer ranges are bounded and consistent: `@clarusjs/ai`, `@clarusjs/eslint-plugin` and `@clarusjs/prettier-plugin` take `clarusjs` at `^` its minor, as the other packages do (they accepted any later version, 2.x included); a plugin from `@clarusjs/create-plugin` takes `vite` at clarusjs's own peer range (`^8.0.0`, not this repo's dev floor) ([#2247](https://github.com/forinda/clarusjs/issues/2247)).

- [#2255](https://github.com/forinda/clarusjs/pull/2255) [`b49bb5a`](https://github.com/forinda/clarusjs/commit/b49bb5a27a7715a92df8e55d34f91e86f75b1216) Thanks [@forinda](https://github.com/forinda)! - Each package but `clarusjs` says in its README that it stays 0.x on purpose, outside clarusjs's 1.0 promise, as the stability page lists them ([#2196](https://github.com/forinda/clarusjs/issues/2196)).

## 0.2.1

### Patch Changes

- [#1836](https://github.com/forinda/clarusjs/pull/1836) [`4d8de24`](https://github.com/forinda/clarusjs/commit/4d8de24888bb471678730bac46315ae2cae4c7e0) Thanks [@forinda](https://github.com/forinda)! - A new plugin starts on TypeScript `^7.1.2` (was `^7.0.2`).

## 0.2.0

### Minor Changes

- [#1700](https://github.com/forinda/clarusjs/pull/1700) [`550d19f`](https://github.com/forinda/clarusjs/commit/550d19f07d75ae98b0552669da5ca78a2ffe3bd0) Thanks [@forinda](https://github.com/forinda)! - `pnpm create @clarusjs/plugin` has two more kinds, and kinds combine (`--kind provide,env`, or `all`). `provide` writes the server, request and browser maker modules, typed with `satisfies`, each declaring its value's type on `App` or `Locals`, which apps see through `.clarusjs/plugins.d.ts`; a test checks the values and the types. `env` writes the plugin's env contract, exported as `<name>/env` for apps to extend. clarusjs/runtime exports `BrowserMakers`, the browser counterpart of `ServerMakers` and `RequestMakers`; its `env` is typed as Vite gives it (`MODE` and `BASE_URL` strings, `DEV`, `PROD` and `SSR` booleans).

### Patch Changes

- [#1700](https://github.com/forinda/clarusjs/pull/1700) [`628ab12`](https://github.com/forinda/clarusjs/commit/628ab12ddcb401e11878532cad1496e82c0fb2dd) Thanks [@forinda](https://github.com/forinda)! - What plugins provide is typed in the app with no import of its own: the build, the dev server and `clarusjs check` write `.clarusjs/plugins.d.ts`, which imports each module a plugin provides, so the `declare module` blocks there type `app` and `useLocals()`. Add it to your tsconfig's `include` with the other `.clarusjs/` files. `clarusjs check` now runs the plugins' setup to find those modules; a setup that throws there is reported and the rest still checks. Generated plugins declare each value's type in its maker module. A plugin's env contract that an app also extends (`defineEnv({ extends: [notesEnv] })`) no longer clashes with itself when its module is loaded twice, once by package name and once by path. A key declared again by the same owner is one declaration. The generator no longer writes an empty "writes its files" test for a plugin without hooks or an adapter.

## 0.1.0

### Minor Changes

- [#1692](https://github.com/forinda/clarusjs/pull/1692) [`71dcbfb`](https://github.com/forinda/clarusjs/commit/71dcbfb06ca85c95df1f4a4ce0147a988c44b57b) Thanks [@forinda](https://github.com/forinda)! - New package: `pnpm create @clarusjs/plugin my-plugin` (also `npm create`) writes a clarusjs plugin package, with build hooks, a deployment adapter or both (`--kind`). It comes with a test that runs `checkPlugin()` from `clarusjs/plugin/testing` on a fixture site, so the plugin keeps the plugin rules from its first commit. No dependencies.
