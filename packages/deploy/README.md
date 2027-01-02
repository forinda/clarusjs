# @clarusjs/deploy

Deployment adapters for [clarusjs](https://clarusjs.com): Netlify, Vercel and Cloudflare. Each is a Vite plugin, imported from its own subpath; there is no root import.

```sh
pnpm add -D @clarusjs/deploy
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify' // or vercel from '@clarusjs/deploy/vercel', cloudflare from '@clarusjs/deploy/cloudflare', cpanel from '@clarusjs/deploy/cpanel'

export default defineConfig({ plugins: [clarusjs({ routes: { '/account/*': 'server' } }), netlify()] })
```

- `netlify()`: server routes as one Netlify Function (Frameworks API), static files served first.
- `vercel()`: the Build Output API in `.vercel/output`, with the server bundled.
- `cloudflare()`: a worker in `dist/client/_worker.js/` and `_routes.json`, for Pages or a Worker with static assets.
- `cpanel()`: shared hosting run by cPanel, on Apache or LiteSpeed: `dist/client/.htaccess` (headers, redirects, pretty URLs, the 404 page), and, with server routes, `dist/app.cjs`, the startup file of cPanel's Node.js app.


`@clarusjs/deploy/storage` holds types only: `Files` (what `app.files` is) and its `FileInfo`, `ListPage`, `Body` and `ByteRange`, for a store of your own, such as the [bucket recipe](https://clarusjs.com/guide/bucket-files).

The adapters run only during `vite build`: nothing from this package reaches the browser. They are written on clarusjs's plugin API. See the [deploy guide](https://clarusjs.com/guide/deploy) and the [plugin reference](https://clarusjs.com/reference/plugins).

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
