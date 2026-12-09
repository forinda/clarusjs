---
'clarusjs': patch
---

`clarusjs check` reports an error TypeScript gives without a file (a missing `types` entry, for example) at `.clarusjs/tsconfig.check.json` and fails, where it used to drop it and say "No errors." A `tsc` that fails without an error it can read fails the check too. With TypeScript 7.1 and `contentMappers` in the app's tsconfig, the check runs without the mapper, so TypeScript no longer reports TS18068 ("Content mappers require the '--runExternalCode' command line flag").
