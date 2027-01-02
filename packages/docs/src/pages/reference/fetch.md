---
title: "clarusjs/fetch"
group: "APIs"
order: 2
description: "resource(), action(), batch(), request(), json(), text() and configure(): the exact contract of each, with parameters, return values, caveats and usage."
---

# clarusjs/fetch

<p class="td-lead">Data an island fetches itself, in the browser. For the how-to with a live dashboard, see <a href="/guide/fetching">Fetching data</a>; for whole patterns, <a href="/guide/fetching-recipes">Fetching recipes</a>.</p>

```ts
import { resource, action, batch, request, json, text, configure } from 'clarusjs/fetch'
```

## resource()

```ts
resource<T>(fetcher, options?): Resource<T>
```

Runs `fetcher` and gives its answer as `value`, `loading` and `error`. It runs again when a signal the fetcher reads changes.

### Parameters

- **`fetcher({ signal })`** (its type is `Fetcher<T>` {since=0.48.0}, for a helper that builds one): returns the value, or a promise of it; it can be `async`. Any client works (`request()`, `fetch`, axios, ky: see [With axios, ky or your own client](/guide/fetching#with-axios-ky-or-your-own-client)). Return `undefined`, `null` or `false` for "not ready": no request is sent. An async fetcher resolving to `undefined` is "not ready" too, and the last value is kept. Pass `signal` on to `fetch`, so a superseded or abandoned request is cancelled. The fetcher runs in an effect, so it re-runs when a signal it reads changes.
- **`options`** (optional):
  - **`initial`**: the starting value, such as data from the page's `load()`. It's shown in the server HTML, and `loading` is false while the browser fetches again.
  - **`retry`**: how many more attempts after a failure (default `0`), or `{ count, delay(attempt), when(error, attempt) }`. The default delay is 500 ms, doubling, at most 8 s. `when` {since=0.32.0} says whether a failure is worth another attempt; by default a 4xx answer (except 408 Request Timeout and 429 Too Many Requests) and an abort aren't retried, since asking again won't change them, and network errors, 5xx answers and timeouts are. `when: () => true` retries every failure.
  - **`refetch`**:
    - **`interval`** (ms): run again on this interval while the page is visible;
    - **`focus`**: run again when the page is shown again;
    - **`online`** {since=0.40.0}: run again when the connection comes back (the `online` event), hidden pages too, so a resource that failed offline recovers. On by default since 0.41.0, except with `onStart: false` (a resource waiting for its first run isn't started by it); `false` turns it off;
    - **`onStart`** (default `true`): run when the island attaches.
  - **`key`**: a function returning the cache key, an array such as `['items', { page }]`. Answers are cached by it and shared by every resource on the page; a key seen before is served without a request until it's invalidated. A falsy key means "not ready". See [Caching](#caching).
  - **`stale`** (ms, with `key`): a cached answer older than this is fetched again when used. Unset: fresh until invalidated. `0`: always fetched.
  - **`keep`** (ms, with `key`, default 5 minutes): how long an answer nothing shows stays cached.
  - **`timeout`** (ms): fail a run that takes longer, retries included, with a `TimeoutError` (an error, unlike `abort()`). The fetcher's `signal` aborts with it.
  - **`onSuccess(value)`**, **`onError(error)`**, **`onSettled(value, error)`**: called once per request that settles, in the browser. A cancelled run calls none; with `retry`, after the last attempt; a cache hit isn't a request. `onSuccess` or `onError` returning `false` skips [`configure()`](#configure)'s handler. A callback that throws is reported (`reportError`) and changes nothing.
  - **`meta`**: any object, passed to `configure()`'s handlers (`{ success: 'Saved' }`, `{ silent: true }`).

### Returns

A `Resource<T>`:

- **`value`**: the last successful answer, or `initial`. It's kept while a refetch runs and after an error.
- **`loading`**: `true` while a run is in flight (not while revalidating `initial` on attach).
- **`error`**: the last run's error, or `undefined`. It's cleared when a run starts.
- **`refetch()`**: run now, cancelling a run in flight. Returns a promise that settles when this run ends (with its retries), or when a newer run replaces it.
- **`abort()`**: cancel the run in flight. `loading` goes back to `false`, `value` stays, `error` stays empty, and no callback runs. A keyed request still fills the cache for other resources.
- **`mutate(value)`**: show `value` now, for example an optimistic update. The next run replaces it. The answer to a request already in flight doesn't: it is older than your write, so it is dropped (keyed or not).
- **`ready()`**: a promise of the first answer. It resolves with `value` once there is one (at once if there already is), or rejects with the first run's error. On the server it resolves with `initial`. Use it in an event handler or an async function: a script's top level can't `await`.

### Caveats

- **The latest run wins.** An older run's answer is ignored, and its `signal` is aborted.
- **Interval, focus and online refetches skip** while a run is in flight, and interval and focus ones while the page is hidden. Only `refetch()` interrupts a run.
- **On the server the fetcher never runs.** `loading` is `true` without `initial`.
- **Created in an island,** it stops when the island goes away: the request is aborted and its timers are cleared. **Created in a module** (a store), it lives as long as the page.
- **With `refetch: { onStart: false }`,** it doesn't follow its signals until its first run.
- **An `async` fetcher follows the signals it reads before its first `await`.** Signals read after it don't make it run again. An async "not ready" still shows `loading` for a moment (the fetcher has to run to say so); for a chain, the synchronous form (`team.value && json(…)`) doesn't.
- **Reading the resource inside its own fetcher** (a guard on `loading`, a cursor from `value` for "load more") doesn't subscribe it to itself. Declare it with `let` first: the first run happens inside `resource()`, before a `const` is assigned.

### Usage

**Show loading, error and data:**

```tscl
<script>
  import { json, resource } from 'clarusjs/fetch'
  const user = resource(({ signal }) => json('/api/me', { signal }))
</script>
@if (user.value) { <p>{{ user.value.name }}</p> }
@else if (user.error) { <p>Couldn't load. <button (click)="user.refetch()">Retry</button></p> }
@else { <p>Loading…</p> }
```

**Wait for another resource (a chain):**

```ts
const members = resource(({ signal }) => team.value && json(`/api/teams/${team.value.id}/members`, { signal }))
```

**Write it with async/await:**

```ts
const members = resource(async ({ signal }) => {
  const id = team.value?.id
  if (id === undefined) return            // not ready: resolves to undefined
  const res = await fetch(`/api/teams/${id}/members`, { signal })
  if (!res.ok) throw new Error(`members: ${res.status}`)
  return res.json()
})
```

**Follow a state (a page number, a search box):**

```ts
let page = state(1)
const results = resource(({ signal }) => json(`/api/items?page=${page}`, { signal }))
```

**Poll, and retry a flaky endpoint:**

```ts
const prices = resource(load, { retry: 3, refetch: { interval: 10_000 } })
```

**Start from the server's data:**

```ts
const stats = resource(load, { initial: props.stats })
```

**Wait for the data in code:**

```ts
async function exportCsv() {
  const rows = await items.ready()   // the first answer, fetched or already there
  download(toCsv(rows))
}
```

**Update optimistically, then confirm:**

```ts
async function rename(name) {
  user.mutate({ ...user.value, name })
  await fetch('/api/me', { method: 'PATCH', body: JSON.stringify({ name }) })
  await user.refetch()
}
```

## Caching

With `key`, a resource's answers live in a cache shared by the whole page.

- **A key seen before is served without a request,** until `invalidate()` matches it, or it's older than `stale`. `refetch()` always asks.
- **Keys are compared by value**, object properties in any order: `['items', { page: 2, q: '' }]` and `['items', { q: '', page: 2 }]` are one key. Put in the key everything the request depends on: on a cached answer the fetcher doesn't run.
- **Keys are plain values:** strings, numbers, booleans, `null`, arrays and plain objects. They're compared as JSON is written: a property set to `undefined` is left out, and a `Map`, `Set` or class instance becomes `{}`, so two of them would share one entry.
- **One key, one kind of data.** Resources sharing a key share its answer, whatever their fetchers; nothing checks that they fetch the same thing.
- **One request per key at a time.** Resources asking a key that's already loading wait for that request. It ends even if the resource that started it moves on.
- **Moving to another key keeps the previous value** on screen, with `loading` true, until the new answer arrives.
- **`initial` with `key`** fills the entry as fresh, replacing an older cached answer (the server HTML shows the newer data), and every resource showing the key shows it: no browser request until it's invalidated.
- **`mutate(value)`** on a keyed resource writes its entry, so every resource showing it updates.
- **An error isn't cached:** the entry keeps its last answer, and the next use fetches again.
- **Memory:** an answer nothing shows is dropped after `keep`. The cache lives in the page: it survives fragment navigation, not a full reload. On the server there's no cache.

## invalidate()

```ts
invalidate(prefix?: unknown[]): void
```

Marks every cached answer whose key starts with `prefix` as stale. The resources showing one fetch it again now; the others fetch when next used.

### Parameters

- **`prefix`** (optional): the key's first elements. `['items']` matches `['items', { page: 1 }]` and `['items', 'archived']`, not `['itemsArchive']` nor `['other', 'items']`. Without it, everything.

### Caveats

- **A request in flight when you invalidate** is aborted (its `signal`; a `prefetch()` request runs to the end) and isn't stored when it ends: the resources showing the key make a fresh one (one request for all of them), and a resource opening the key later fetches too.

### Usage

```ts
async function rename(id, name) {
  await fetch(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) })
  invalidate(['items'])
}
```

## setData()

```ts
setData<T>(key: unknown[], value: T | ((prev: T | undefined) => T)): void
```

Sets a cached answer, and shows it in every resource using that key. Creates the entry if it's missing.

### Usage

**An optimistic edit, confirmed by the server:**

```ts
async function rename(id, name) {
  setData(['items', { page }], (data) => data && { ...data, rows: data.rows.map((r) => (r.id === id ? { ...r, name } : r)) })
  try {
    await fetch(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) })
  } finally {
    invalidate(['items']) // the server's version wins, also if the request failed
  }
}
```

## prefetch()

```ts
prefetch<T>(key: unknown[], fetcher): Promise<void>
```

Fetches an answer into the cache ahead of time, unless it's there and not invalidated (a resource's `stale` isn't considered here). The promise settles when it's stored. Errors are ignored: the resource that opens the key later fetches again.

### Usage

**The next page, while this one is shown:**

```ts
effect(() => {
  if (list.value && page < list.value.pages)
    prefetch(['records', { page: page + 1 }], ({ signal }) => json(`/api/records?page=${page + 1}`, { signal }))
})
```

## query() {since=0.42.0}

```ts
import { query } from 'clarusjs/fetch/cache'
query<P, T>(name: string, fetcher: (params: P, ctx: { signal: AbortSignal }) => T | Promise<T>, options?): Query<P, T>
```

Defines a query once: a name and a fetcher of its params (one value: an id, an object of filters), with the options (`stale`, `keep`, `retry`, `refetch`, `timeout`, callbacks) its resources share. Its keys are `[name, params]`, so object params in any property order are one key. A query without params (`(_: void, ctx) => …`) has the key `[name]`. It comes from its own module, `clarusjs/fetch/cache`, so a page that doesn't use it pays nothing for it.

| Method | What it does |
|---|---|
| `resource(params, options?)` | A resource for the params `params()` gives, as `resource()` with `key`. `null` or `false`: no params yet, no request. `options` add to or override the query's. |
| `prefetch(params)` | `prefetch()` of these params. |
| `setData(params, value)` | `setData()` of these params, typed by the fetcher's answer. |
| `invalidate(params?)` | `invalidate()` of these params' answer; with none, of every answer of the query. |
| `key(params)` {since=0.42.0} | The cache key of these params' answer: `[name, params]`, or `[name]` without params. |

### Usage

**One definition, used by every island:**

```ts
// src/queries.ts
import { json } from 'clarusjs/fetch'
import { query } from 'clarusjs/fetch/cache'
export const user = query('user', (id: number, { signal }) => json<User>(`/api/users/${id}`, { signal }), { stale: 30_000 })
```

```tscl
<script lang="ts">
  import { request } from 'clarusjs/fetch'
  import { user } from '../queries.ts'
  const { id } = defProps<{ id: number }>()
  const u = user.resource(() => id)
  async function rename(name: string) {
    user.setData(id, (u) => ({ ...u!, name }))
    try {
      await request(`/api/users/${id}`, { method: 'PATCH', body: { name } })
    } finally {
      user.invalidate(id) // the server's version wins, also if the request failed
    }
  }
</script>
```

## setIn() {since=0.42.0}

```ts
import { setIn } from 'clarusjs/fetch/cache'
setIn(key: unknown[], path: (string | number)[], value: unknown | ((current) => unknown)): void
```

Changes one place in a cached answer: `path` from the top (keys and array indexes), and the new value or a function of the value there. Only the objects along the path are copied; everything else keeps its identity, so only the rows and holes reading that place update. A missing step is created (an array for a number step, else an object). Every step is a key of the data: `'__proto__'` is a property like any other, never the object's prototype.

```ts
setIn(['records', { page }], ['rows', i, 'name'], 'Ada')
setIn(['user', 7], ['tags'], (tags: string[]) => [...tags, 'new'])
```

## seed() {since=0.42.0}

```ts
import { seed } from 'clarusjs/fetch/cache'
seed<P, T>(query: Query<P, T>, params: P, value: T): void
```

On the server, in a `load()`, a component's loader or a `<script server>`: sends `value` to the browser as `query`'s cached answer for `params`, in the page's data block. The browser stores it as the page arrives, timed by its own clock: it replaces an answer the tab cached before (from an earlier visit), and not one cached after. A resource of that query and those params then starts from it with no request while it's fresh: with `stale`, until `stale` ms after the page arrived (`stale: 0` asks at once); without, until something marks it stale (`invalidate()`). In the browser, and outside a page render, it does nothing.

```ts
// src/pages/users/[id].load.ts
import { seed } from 'clarusjs/fetch/cache'
import { user } from '../../queries.ts'
import { findUser } from '../../db.ts' // your data access: (id: number) => Promise<User>

export async function load({ params }: { params: { id: string } }) {
  const u = await findUser(Number(params.id))
  seed(user, u.id, u) // the island's user.resource(() => id) needs no request while the answer is fresh
  return { id: u.id }
}
```

- **The server's HTML shows the seed** {since=0.43.0}: a resource on a key the render seeded renders the seeded answer, not its loading state, so the HTML and the attached island agree from the first byte. Seed before the component renders: in `load()`, a component loader or `<script server>`. A key the render didn't seed still renders its loading state. A key seeded twice in one render uses its first seed, on the server and in the browser.
- **Seeds are public:** they are in the page's HTML. Private-looking keys (`password`, `apiKey`…) are warned about, as in island props: on the route's first render, the one the server checks.

## batch()

```ts
batch<T>(load, options?): { get(key): Promise<T> }
```

Sends the keys asked at the same moment as one request, from any island on the page.

### Parameters

- **`load(keys, { signal })`**: fetch the answers for `keys`. Return an object with one entry per key (or a promise of it).
- **`options`** (optional):
  - **`wait`** (ms): collect keys for this long. By default, until the current task ends.
  - **`max`**: at most this many keys per request; more are split.

### Returns

`{ get(key) }`. `get` returns a promise of that key's answer.

### Caveats

- **The islands asking in the same task share a request** (those attaching as the page loads). Islands that attach later, on idle or when visible, send their own unless `wait` covers them.
- **Asks for the same key share a request** while it's in flight. After it settles, a new ask goes out again: answers aren't cached.
- **A key missing from the answer** rejects with `batch: no answer for "key"`, as does every key when the answer isn't an object. A failed request rejects every key in it.
- **`max` below 1** counts as 1.
- **Once sent, a request runs to the end,** even if the islands that asked have gone (others may be waiting on it).

### Usage

```ts
// src/stores/stats.ts: shared, so every card on the page joins the same request
export const stats = batch((keys, { signal }) => json(`/api/stats?keys=${keys.join(',')}`, { signal }))
```

```ts
// in each card's script
const stat = resource(() => stats.get(key))
```

## action()

```ts
action<I = void, R = unknown>(fn, options?): Action<I, R>
```

A one-off async call from the browser (save, delete, like), with its state for the template.

### Parameters

- **`fn(input, { signal })`**: runs the call; returns the answer or a promise of it, from any client (`request()`, axios, ky…). Pass `signal` on to it. The call ends when `signal` aborts (a cancel or a timeout) even if `fn` doesn't use it.
- **`options`** (optional):
  - **`timeout`** (ms): fail a call that takes longer, with a `TimeoutError` (an error).
  - **`invalidates`** {since=0.32.0}: the cache keys a call changes, `[['posts'], ['post', id]]`, or a function of its input, `(id) => [['posts'], ['post', id]]`. When the call succeeds they're [invalidated](#invalidate) (by prefix, as `invalidate()`), before `onSuccess`; a failed call invalidates nothing.
  - **`optimistic`** {since=0.38.0}: `{ key, update }`, an optimistic edit. `update(current, input)` changes the cached entry at `key` (a [cache key](#caching), or a function of the input) as the call starts, as [`setData()`](#setdata) does. Once the last edit of that key settles, the key is [invalidated](#invalidate) and fetched again, so the server's answer wins; when every edit since its last confirmed value failed, that value comes back instead, with no request. A failure never undoes another edit of the key still in flight. A call that joins one in flight (an equal input) edits nothing again. A cancelled or timed-out call isn't a failure: it may have reached the server, so its key is fetched again {since=0.43.1}. An `update()` or `key()` that throws fails the call, as a failed request does {since=0.43.1}.
  - **`concurrency`**: what a call while one runs does. `'join'` (default): a call with an equal input (compared as JSON, like keys) shares the one in flight (no double submit); a call with another input runs alongside it. `'latest'`: it cancels the calls in flight and runs. `'queue'` {since=0.42.0}: it runs once the calls before it have settled, in call order, equal inputs too (saves that must reach the server in order); a failure doesn't stop the queue, and `abort()` cancels the running call and every queued one, which then never start.
  - **`onSuccess(result, input)`**, **`onError(error, input)`**, **`onSettled(result, error, input)`**, **`meta`**: as for [`resource()`](#resource), once per call. A cancelled call calls none.

### Returns

An `Action<I, R>`:

- **`pending`**: a call is in flight (any of them, when several inputs run at once).
- **`error`**: the last call's error (a timeout, not a cancel). Cleared when a call starts.
- **`result`**: the last successful answer, kept until the next success. With calls running side by side, it's the newest call's: an older call that answers after a newer one has is dropped {since=0.44.0}. `error` follows the same rule.
- **`run(input)`**: call it. Resolves to the answer, or `undefined` if it failed or was cancelled. Never rejects.
- **`runAsync(input)`**: call it, and reject with the error (or the `AbortError` of a cancel).
- **`abort()`**: cancel the calls in flight. `pending` goes back to `false`, no error, no callbacks.

### Caveats

- **On the server nothing runs:** `run()` and `runAsync()` resolve `undefined`.
- **Created in an island,** a call in flight is cancelled when the island goes away.
- **One input.** For several values, pass an object: `save.run({ id, title })`.

### Usage

```ts
const save = action((draft: Draft, { signal }) => request('/api/drafts', { method: 'POST', body: draft, signal }), {
  timeout: 10_000,
  meta: { success: 'Saved' },
})
// <button (click)="save.run(draft)" [disabled]="save.pending">Save</button>
try { await save.runAsync(draft); go('/drafts') } catch {}
```

## request()

```ts
request<T = any>(url, options?): Promise<T>
```

`fetch(url, options)`, then the response read by its `Content-Type`:

| Content-Type | Read as |
|---|---|
| `application/json`, `*/*+json` (`application/problem+json`) | JSON |
| `text/*`, `*/*xml` | text |
| anything else | `Blob` |
| a `204` response | `undefined` |

A response that isn't 2xx throws an `Error` naming the URL and status (`/api/me: 404 Not Found`), with `status` and `data` (the body, read the same way), so `retry` and `error` see it. `T` defaults to `any`.

### Parameters

- **`url`**: a string or `URL`.
- **`options`**: `fetch`'s options, and:
  - **`body`**: what `fetch` takes, or a plain object or array, sent as JSON with `Content-Type: application/json` unless you set one;
  - **`as`**: what to read, whatever the `Content-Type`: `'json'`, `'text'`, `'blob'`, `'arrayBuffer'`, `'formData'`, `'stream'` (the `ReadableStream`), `'response'` (the `Response`, unread);
  - **`parse`**: your own readers by content type, without parameters (`{ 'application/x-ndjson': (res) => … }`), ahead of the built-in ones and `as`;
  - **`timeout`** (ms): abort with a `TimeoutError`, together with `signal`.

### Usage

```ts
const csv = await request<string>('/api/export', { timeout: 10_000 })
await request(`/api/posts/${id}`, { method: 'PATCH', body: { title } })
try { await request('/api/signup', { method: 'POST', body: form }) } catch (e) { errors = e.data?.errors }
```

## json()

```ts
json<T = any>(url, options?): Promise<T>
```

`request()` with `as: 'json'`: the body as JSON, whatever the `Content-Type`. Errors as `request()`'s (`status`, `data`). Its options are `request()`'s, and are passed on to `fetch` without the clarusjs ones.

```ts
const me = resource(({ signal }) => json<User>('/api/me', { signal }))
```

## text()

```ts
text(url, options?): Promise<string>
```

`request()` with `as: 'text'`.

## events() {since=0.30.0}

```ts
events(source: string | URL | Response | ReadableStream | null, options?): AsyncIterable<{ event: string; data: string; id: string }>
```

Server-sent events (such as [`eventStream()`](/reference/server#eventstream) sends) as an async iterable, each as it arrives. `source` is a URL, requested with `request()` and its options (any method and body, which `EventSource` can't send), or a body already fetched (`request(url, { as: 'stream' })`). `event` is `'message'` when the frame names none; `data` is the frame's data lines joined with newlines (`JSON.parse` it for an object); `id` is the last id the stream sent.

```ts
for await (const { event, data } of events('/api/progress', { signal })) {
  if (event === 'done') break
  percent = JSON.parse(data).percent
}
```

### Caveats

- **A non-2xx answer throws** as `request()`'s does, before the first event, when `source` is a URL. A `Response` you pass is read as it is: check its `ok` first.
- **Leaving the loop** (`break`, `return`, an error) cancels the request. So does `signal`, when `source` is a URL; for a `Response` or stream you pass, give the signal to the request that made it.
- **No reconnecting:** unlike `EventSource`, it reads one answer. Comments (keep-alive pings) are skipped, and an unfinished last frame is dropped.

## ndjson() {since=0.30.0}

```ts
ndjson<T = any>(source: string | URL | Response | ReadableStream | null, options?): AsyncIterable<T>
```

Newline-delimited JSON (`application/x-ndjson`, one value per line), each value as its line arrives. `source` as for [`events()`](#events). Blank lines are skipped; a line that isn't JSON throws, naming its number. Leaving the loop cancels the request.

```ts
for await (const row of ndjson<Row>('/api/export')) rows = [...rows, row]
```

## upload() {since=0.30.0}

```ts
upload<T = any>(url, options?: RequestOptions & { onProgress?(progress: { loaded: number; total: number }): void }): Promise<T>
```

`request()` with upload progress: sent with `XMLHttpRequest`, since `fetch` can't report how much of a body has been sent, then read and checked as `request()` does (`as`, `parse`, a non-2xx answer throws with `status` and `data`). `onProgress` hears the bytes sent so far; `total` is 0 when the browser can't tell.

```ts
await upload(signedUrl, { method: 'PUT', body: file, headers: { 'content-type': file.type }, onProgress: ({ loaded, total }) => { if (total) sent = loaded / total } })
```

### Caveats

- **The body** is anything `XMLHttpRequest` sends (a `File`, `Blob`, `FormData`, string) or a plain object or array (as JSON), not a stream.
- **`signal` and `timeout` abort it,** rejecting with the signal's reason (an `AbortError`, or a `TimeoutError`).
- **Options `XMLHttpRequest` can't honour are refused** before anything is sent: `redirect: 'error'` or `'manual'` (it always follows redirects, sending the body again on a 307 or 308), `credentials: 'omit'` (it sends same-origin cookies), and `mode: 'same-origin'` (it sends cross-origin under CORS). Send those with `request()`.
- **`credentials: 'include'`** sends cookies to another origin; by default only same-origin requests carry them, as with `fetch`.

## api() {since=0.29.0}

```ts
function api(route: EndpointRoute, method: Method, input?: { params?; query?; body? }, options?: Omit<RequestOptions, 'body' | 'method' | 'as' | 'parse'>): Promise<Answer>
```

Calls one of your [endpoints](/reference/server#endpoints) by its route: `params` put in (each segment encoded, a catch-all's value segment by segment), `query` as the query string (an array repeats its key; numbers and booleans as strings; `undefined` left out), and `body` sent as [`request()`](#request) sends it (an object as JSON, `FormData` as is). The URL is under the site's base. The answer is read and errors thrown as `request()` does them; a HEAD (an endpoint's own, or its GET's) answers `undefined`. To read an answer another way (`as`, `parse`), call [`request()`](#request).

```ts
import { api } from 'clarusjs/fetch'

const { user } = await api('/api/users/[id]', 'PATCH', { params: { id: 7 }, body: { name: 'Ada' } })
```

`clarusjs check` and the dev server write `.clarusjs/endpoints.d.ts`: every endpoint's route and the types of its handlers. With it, a route or method that doesn't exist is a type error, and for a [`defineHandler()`](/reference/server#definehandler) so are params, query or a body its schemas don't take; the answer is typed as what its data becomes once sent as JSON ([`Serialize`](#serialize)). Add `.clarusjs/endpoints.d.ts` to your tsconfig's `include` for your editor, as for `routes.d.ts`.

### Caveats

- **A plain handler's answer is `unknown`:** only a `defineHandler()` says what it returns. Check it, or give its type yourself.
- **A failed check throws:** a `defineHandler()` that refuses the request answers 400, so `api()` throws a `ResponseError` whose `data` is the problem details (`part`, `issues`).
- **Values a schema coerces** (`z.coerce.number()`) take a string, number or boolean.
- **In the browser:** the URL is relative to the site. On the server, call your code directly rather than your own endpoint.

### Serialize

```ts
type Serialize<T>
```

What a value becomes once sent as JSON and read back: a `Date` (or anything with `toJSON()`) its JSON, so a string; a `Map` or `Set` `{}`; functions, symbols and `undefined` left out of objects (a property that may be `undefined` becomes optional), and `null` in arrays; a tuple stays a tuple (`[number, Date]` is `[number, string]`). A `bigint` is `never`: `JSON.stringify()` throws on it, so convert it first. A `defineHandler()` that returns nothing answers 204, so `undefined`.

## configure()

```ts
configure({ onSuccess?, onError? }): void
```

Sets handlers every resource and action calls after its own callbacks: one place for toasts. Each gets the value or error, and `{ meta }` (the resource's `meta`). A resource's own `onSuccess` or `onError` returning `false` skips them. Calling it again replaces the handlers. Call it once, in a module every island imports.

```ts
configure({
  onError: (e, { meta }) => { if (!meta?.silent) toast.error(String(e)) },
  onSuccess: (_, { meta }) => { if (meta?.success) toast(String(meta.success)) },
})
```

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `ActionOptions` | `clarusjs/fetch` | `action()`'s options: `timeout`, `concurrency`, and the callbacks and `meta` a resource takes. |
| `Query` | `clarusjs/fetch/cache` | What `query()` returns: `resource()`, `prefetch()`, `setData()` and `invalidate()` by its params. |
| `ApiInput` | `clarusjs/fetch` | What `api()` sends: `params` (the route's), `query` and `body`, typed by the endpoint's schemas when it's a `defineHandler()`; values a schema coerces (`z.coerce.number()`) take strings, numbers or booleans. |
| `ApiOutput` | `clarusjs/fetch` | What `api()` resolves to: a `defineHandler()`'s data as JSON gives it back (`undefined` for nothing, and for HEAD); `unknown` for a plain handler or one that returns only a `Response`. These types come from the endpoint registry the plugin generates in a project; without it (`api()` outside one) `ApiOutput` is `any`. |
| `Batch` | `clarusjs/fetch` | Keys asked of one endpoint at the same moment, answered by one request: what `batch()` gives. |
| `CacheKey` | `clarusjs/fetch` | A cache key: one of `Keys`', else any array. |
| `Callbacks` | `clarusjs/fetch` | What happens after a request settles, once per request (an event, so the same error twice is two calls; an effect on `error` is for state). A cancel calls none of them; with `retry`, after the last attempt. Browser only. |
| `Handlers` | `clarusjs/fetch` | Handlers for every resource and action on the page, after their own callbacks: toasts in one place. |
| `KeyPrefix` | `clarusjs/fetch` | The start of a cache key, as `invalidate()` takes. |
| `Keys` | `clarusjs/fetch` | Your app's cache keys, by name, with the arguments after it, declared by merging. Empty, keys are `unknown[]`. |
| `ReadAs` | `clarusjs/fetch` | What `request()` reads from a response: by default from its `Content-Type` (JSON for `application/json` and `+json` types, text for `text/*` and XML, else a Blob; nothing for a 204), or as `as` says. |
| `ResourceOptions` | `clarusjs/fetch` | `resource()`'s options: a starting value, retry, refetch, and (with `key`) caching. |
| `ServerSentEvent` | `clarusjs/fetch` | One server-sent event: its `event` ('message' when the frame names none), `data` (its data lines joined with newlines: JSON.parse it for an object) and `id` (the last id the stream sent). |
| `StreamSource` | `clarusjs/fetch` | What events() and ndjson() read: a URL (requested with request()), or a body already fetched. |
| `UploadOptions` | `clarusjs/fetch` | `upload()`'s options: request()'s, plus `onProgress`, told how much of the body has been sent (`total` is 0 when the browser can't tell). |
| `EndpointRoute` | `clarusjs/fetch` | A route `api()` takes: one of the generated endpoints, or any string without them. |
| `RequestOptions` | `clarusjs/fetch` | `request()`'s options: `fetch`'s, plus `body` (a plain object or array is sent as JSON), `as`, `parse` and `timeout`. |
| `RequestOptions` | `clarusjs/fetch` | `request()`'s options: `fetch`'s, plus `body` (a plain object or array is sent as JSON), `as`, `parse` and `timeout`. |
