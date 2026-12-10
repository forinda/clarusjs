---
'clarusjs': patch
---

Dev: an error the browser forwards to the terminal (Vite's `server.forwardConsole`, on by default under coding agents) no longer crashes the dev server when a stack frame comes from a styled component whose module hasn't loaded yet. Works around a Vite bug (#803, #805).
