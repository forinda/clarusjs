---
"@clarusjs/create-plugin": patch
"@clarusjs/ai": patch
"@clarusjs/theme-docs": patch
---

The CLIs answer `--help` and `--version` first: `pnpm create @clarusjs/plugin --help` wrote a package folder named `clarusjs---help`, and now also refuses an unknown option or a second name; `clarusjs-ai --version` said "unknown option"; `clarusjs-docs-versions --help` said "no versions.json" (#2249).
