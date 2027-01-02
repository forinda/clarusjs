# @clarusjs/create-plugin

Scaffold a [clarusjs](https://clarusjs.com) plugin:

```sh
pnpm create @clarusjs/plugin images            # asks what it does
npm create @clarusjs/plugin images -- --kind hooks
```

`--kind` is any of `hooks` (build steps), `adapter` (a deployment host), `provide` (values for the app, with their types) and `env` (the variables it needs), comma-separated (`--kind provide,env`); `both` is hooks and adapter, `all` is every kind. An unscoped name gets the `clarusjs-` prefix (`clarusjs-images`); a scoped one (`@you/images`) is kept. The folder is the name's last part.

The package it writes has its plugin in `src/index.ts` and a test that runs `checkPlugin()` from `clarusjs/plugin/testing` on a one-page fixture site: the plugin rules, two real builds, and its own output. See [Writing a plugin](https://clarusjs.com/reference/plugins#writing-a-plugin).

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
