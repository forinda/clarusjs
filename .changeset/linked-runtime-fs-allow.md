---
'clarusjs': patch
---

Dev: the island loader (`/cl-loader.js`) is served when clarusjs is linked from outside the app (`pnpm link`, a monorepo outside the project root) instead of a silent 404: the plugin adds clarusjs's runtime folder to `server.fs.allow`, keeping the project's own list or Vite's default (#889).
