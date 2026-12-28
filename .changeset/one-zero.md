---
"clarusjs": major
---

clarusjs 1.0, the first stable release (#1043). From here on it follows semver (RELEASE.md, Versioning):

- **Frozen in 1.x:** the template syntax and the script form (`defProps()`, `defModel()`, `defEvents()`, `defContext()`, `defAttrs()`), the Vite plugin's options, every documented export (all `@stability stable`, except the compiler's component and icon helpers, which stay experimental), the CLI's commands, flags and exit codes, and the frozen tier of the HTML contract (what authors and hosts write or read; `docs/architecture.md` §5).
- **Minors** only add, or deprecate with a warning and `clarusjs migrate` support lasting at least one minor.
- **Majors** remove or change anything above.

Upgrading from 0.42: the plugin's `adapter` option, deprecated since 0.34, is gone (see its own entry); `clarusjs migrate --write` moves it to the adapter's plugin. Nothing else changes for an app.
