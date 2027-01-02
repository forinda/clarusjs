# @clarusjs/prettier-plugin

Format [clarusjs](https://github.com/forinda/clarusjs) `.tscl` components with Prettier: the template is indented like HTML, `<script>` is formatted as JavaScript and `<style>` as CSS, with your project's Prettier options.

```sh
pnpm add -D prettier @clarusjs/prettier-plugin   # with clarusjs in the project: it reads files with its parser
```

```json
// .prettierrc
{ "plugins": ["@clarusjs/prettier-plugin"] }
```

```sh
npx prettier --write "src/**/*.tscl"
```

Directives at the top (`@import`, `@input`…), `{{-- --}}` comments and `verbatim` contents are kept as written. With the clarusjs language server, Format Document uses the same Prettier and config. See the [Formatting guide](https://clarusjs.com/guide/formatting).

Long inline tags (`<a>`, `<span>`) are wrapped by hugging their text (`>← Products</a\n>`): that is Prettier's HTML printer with its default `htmlWhitespaceSensitivity: "css"`, which keeps whitespace where it shows on the page. `"ignore"` breaks them the usual way, but may add or remove whitespace that shows. The [Formatting guide](https://clarusjs.com/guide/formatting#long-inline-tags) has both outputs and a recommended config.

MIT licensed.

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
