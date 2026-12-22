---
'clarusjs': patch
---

`clarusjs check`'s `context-provider` warning now covers context reads through a typed key (`contextKey('menu')` in the script or a project module), and a provider with such a key provides only that context.
