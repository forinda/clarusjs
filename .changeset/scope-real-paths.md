---
'clarusjs': patch
---

A project reached through another spelling of its folder (a symlink or junction, a Windows 8.3 short name such as a `TEMP` under `C:\Users\RUNNER~1`) gives each component one scope class in every build: the builds and the page graph could reach a file by different spellings, and an island's browser-rendered HTML then carried another class than its stylesheet. Each component is also lowered once for both builds there, as elsewhere (#1742).
