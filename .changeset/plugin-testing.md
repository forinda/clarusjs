---
'clarusjs': minor
---

New, experimental: `checkPlugin()` from `clarusjs/plugin/testing`. Call it in a plugin's tests and it fails when the plugin breaks the plugin rules: its shape and name, its setup (known steps, the same hooks when run again), an adapter's `hostFiles`, and two real builds that must pass the seal on dist/client and give the same files byte for byte. One error lists every broken rule with its docs link. Node only; nothing reaches a browser.
