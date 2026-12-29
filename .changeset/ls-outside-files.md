---
"@clarusjs/language-server": patch
---

A `.tscl` file outside every workspace folder (VS Code opened on a single file) is read with its own app: the nearest folder with a `package.json` gives its by-name components and aliases, instead of the server's working folder, which gave false errors such as `[(value)] on <text-field>` (#2064).
