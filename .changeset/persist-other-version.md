---
"clarusjs": patch
---

`persist()` ignores another tab's value it can't read (another version after a deploy, a hand edit): only a removed key restores the initial value, so two tabs on different versions no longer keep resetting each other. A cookie over 4 KB, which browsers drop, is warned about in development (#1902).
