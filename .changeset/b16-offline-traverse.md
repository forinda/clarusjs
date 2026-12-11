---
'clarusjs': patch
---

Offline, a Back or Forward that fails to load its page goes back to the history entry still shown (#1054): the URL and the page agree again, and nothing reloads. A link that fails offline already stayed put (#904).
