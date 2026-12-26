---
title: "clarusjs/persist"
group: "APIs"
order: 12
description: "clarusjs/persist: keep a store across page loads in localStorage, sessionStorage or a cookie the server renders."
---

# clarusjs/persist {since=0.42.0}

Keeps a store (a module-level `state()`) across page loads. Its own module: a page that doesn't import it ships none of it. How to use it: [Keeping a store across page loads](/guide/stores#keeping-a-store-across-page-loads).

```ts
// stores/theme.ts
import { state } from 'clarusjs/runtime'
import { persist } from 'clarusjs/persist'

export const theme = persist(state<'light' | 'dark'>('light'), 'theme', { storage: 'cookie' })
```

## persist()

```ts
persist<T>(store: Signal<T>, key: string, options?: PersistOptions): Signal<T>
```

Restores the stored value when the module loads, writes the store on each change (not its initial value), and returns the store. Call it once, where the store is made.

### Parameters

- **`store`**: a module-level `state()`.
- **`key`**: the storage key, or with `storage: 'cookie'` the cookie's name (a name that isn't a valid cookie name throws).
- **`options`** (`PersistOptions`):
  - **`storage`**: `'local'` (default): `localStorage`, every tab, until cleared. `'session'`: `sessionStorage`, this tab. `'cookie'`: a cookie, sent with each request, so the server renders the stored value.
  - **`version`**: a number (default `0`). A value stored by another version is dropped and the store keeps its initial value: raise it when the value's shape changes.
  - **`maxAge`**: with `'cookie'`, how long the cookie lasts, in seconds (default a year).

### Caveats

- **JSON only.** The value goes through `JSON.stringify`: a `Date` comes back as a string, a `Map` or a `Set` as `{}`. A stored value that isn't what `persist()` wrote (another app's, a hand edit) is ignored.
- **Check what you read.** Storage and cookies hold whatever was written last, and a cookie is whatever the visitor sends: treat the value as you would data from a request. It is rendered escaped, like any value.
- **The server sees only cookies.** With `'local'` or `'session'`, the server renders the initial value and the stored one appears when the islands attach. With `'cookie'`, the server renders each request's own cookie value, in templates, server code and `shared(store)` alike, so there's no flash, on pages the server renders for each request: a prerendered page has no request to read, so it shows the initial value until the islands attach. A cookie holds about 4 KB: keep the value small.
- **Other tabs.** With `'local'`, a change in another tab sets the store here too (the `storage` event); removing the key brings back the initial value. Cookies and `'session'` don't follow other tabs.
- **Blocked storage.** Private browsing, a sandboxed frame or a full quota leave the store working, unpersisted.
- **The cookie** is written with `path=/`, `samesite=lax`, and `secure` on HTTPS. It isn't `HttpOnly` (the page writes it), so never keep a secret in it.
