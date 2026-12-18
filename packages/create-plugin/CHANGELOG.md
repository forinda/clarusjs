# @clarusjs/create-plugin

## 0.1.0

### Minor Changes

- [#1692](https://github.com/forinda/clarusjs/pull/1692) [`71dcbfb`](https://github.com/forinda/clarusjs/commit/71dcbfb06ca85c95df1f4a4ce0147a988c44b57b) Thanks [@forinda](https://github.com/forinda)! - New package: `pnpm create @clarusjs/plugin my-plugin` (also `npm create`) writes a clarusjs plugin package, with build hooks, a deployment adapter or both (`--kind`). It comes with a test that runs `checkPlugin()` from `clarusjs/plugin/testing` on a fixture site, so the plugin keeps the plugin rules from its first commit. No dependencies.
