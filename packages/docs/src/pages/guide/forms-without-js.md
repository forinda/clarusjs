---
title: "Forms without JavaScript"
group: "Interactivity"
order: 8
description: "Forms that post without JavaScript: method and action on every form, post/redirect/get through an endpoint, the site address behind a proxy, uploads."
---

# Forms without JavaScript

<p class="td-lead">A form posts on its own: the browser sends its named fields to its <code>action</code>. Write every form so it works that way, and the <a href="/guide/form-validation">forms engine</a> adds checks and errors on top once its island attaches.</p>

JavaScript can fail to arrive (a slow network, a blocked script, an error), and an island attaches some time after the page shows. A form that posts without it still works in that time.

## `method` and `action` on every form

Give each form where it posts and how. A field bound with `[(value)]` or `[(checked)]` is named by its path:

```tscl
<script>
  import { form } from 'clarusjs/forms'
  let signup = state({ name: '', email: '' })
  const f = form(signup)
</script>

<form method="post" action="/api/signup" [engine]="f">
  <div data-cl-field><label for="name">Name</label> <input id="name" required [(value)]="signup.name"> <small data-cl-message></small></div>
  <div data-cl-field><label for="email">Email</label> <input id="email" type="email" required [(value)]="signup.email"> <small data-cl-message></small></div>
  <button>Sign up</button>
</form>
```

- **Without `method` and `action`,** a form sends a `GET` to the page it's on, with its fields in the URL: an email address ends up in the address bar and the server's logs.
- **A field is sent by its `name`.** `[(value)]="signup.email"` names it `email` {since=0.38.0}, `[(value)]="order.rows[$index].qty"` `rows.0.qty`; a `name` of your own wins. A field bound to the whole value (`[(value)]="query"`) or to a component's `@model` gets none: give it one. An unbound field needs its own too.
- **A field that may hold a secret is never named for you:** a password, a `[type]` or `[autocomplete]` known only when rendered, an `autocomplete` of `current-password`, `new-password`, `one-time-code` or `cc-…`, a field with a `[...]` spread, or one that is its component's root (it takes what it's passed, `type="password"` among it). A `GET` puts its fields in the URL (a form without `method`, or a button's `formmethod`), so naming one is your call: give it its `name`, in a form that posts.
- **A radio isn't named for you either:** outside a form, radios of one name are one group across the whole page, so two instances of a component would clear each other's choice. Give a radio group its `name`, one per instance.
- **Dotted names arrive nested** in a [`defineHandler()`](/reference/server#definehandler) body: `rows.0.qty` and `rows.1.qty` as `{ rows: [{ qty }, { qty }] }`, so the schema that checks the island's values checks the post.

This order form names nothing itself: its fields post as `customer.name`, `rows.0.qty` and `rows.1.qty`, and `/api/demo-order` answers with the body it got, nested. Turn JavaScript off to see the same.

<orderFormDemo />

- **Before the island attaches** and without JavaScript, the browser checks `required`, `type` and the other constraints itself, then posts.
- **With the engine,** a submit is checked first. Without a `submit` option, a valid form then posts the usual way, to its `action`: the same request as without JavaScript. With `submit`, the engine calls your function instead, and `action` is where the form posts while there's no JavaScript.

## Post, redirect, get

The endpoint that takes the post answers with a redirect (`303 See Other`) to a page. The browser then loads that page with a `GET`, so a reload shows it again instead of posting twice.

::: code-group handler
```ts [defineHandler()]
// src/pages/api/signup.ts
import { defineHandler, redirect } from 'clarusjs/server'

// No body schema: the form is read and checked here, so a failure can redirect.
export const POST = defineHandler(async ({ request }) => {
  const data = await request.formData()
  const name = String(data.get('name') ?? '').trim()
  const email = String(data.get('email') ?? '').trim()
  if (!name || !email.includes('@')) return redirect('/signup?error=invalid', 303)
  await signups.add({ name, email })
  return redirect('/signup/thanks', 303)
})
```
```ts [RequestHandler]
// src/pages/api/signup.ts
import { redirect, type RequestHandler } from 'clarusjs/server'

export const POST: RequestHandler = async ({ request }) => {
  const data = await request.formData()
  const name = String(data.get('name') ?? '').trim()
  const email = String(data.get('email') ?? '').trim()
  if (!name || !email.includes('@')) return redirect('/signup?error=invalid', 303)
  await signups.add({ name, email })
  return redirect('/signup/thanks', 303)
}
```
:::

- **Check everything again on the server.** The browser's checks and the engine's are for the visitor; a request can come from anywhere. A [Standard Schema](https://standardschema.dev) in a `.ts` module runs in both places, and [`defineHandler()`](/reference/server#definehandler) checks a form body with one (it reads `application/x-www-form-urlencoded` and `multipart/form-data` as well as JSON). Its own answer to a body that fails is a `400` with JSON, which suits a `fetch()`: for a form posted without JavaScript, read and check the body yourself, and redirect.
- **Say what went wrong on the page you redirect to,** from its URL: a [server route](/guide/rendering-modes) reads `url.searchParams` in its `load()`. Keep the values a visitor typed out of the URL.
- **The endpoint must be on a server.** A [static](/guide/rendering-modes) host serves files only: deploy the site to a host that runs its endpoints ([Deploying](/guide/deploy)).
- **Writes from other sites are refused.** A `POST` whose `Origin` isn't the site's gets a `403` ([what the server does for you](/guide/api-routes#what-the-server-does-for-you)), and a form on your own pages passes.

## Errors on the page {since=0.38.0}

A form can post to its own page instead, when that page is a [server route](/guide/rendering-modes). Its `.load.ts` exports `POST`, and a post that fails renders the page again with what was sent and each error by its field: no redirect, nothing in the URL.

::: code-group handler
```ts [defineHandler()]
// src/pages/signup.load.ts
import { defineHandler, fail, redirect, type LoadContext } from 'clarusjs/server'
import { signupSchema } from '~/signup.ts'

export const POST = defineHandler({ body: signupSchema }, async ({ body }) => {
  if (await users.has(body.email)) return fail(409, { values: body, errors: { email: 'That email already has an account.' } })
  await users.add(body)
  return redirect('/welcome', 303)
})

export function load({ posted }: LoadContext) {
  return { posted }
}
```
```ts [RequestHandler]
// src/pages/signup.load.ts
import { fail, redirect, type LoadContext, type RequestHandler } from 'clarusjs/server'
import { signupSchema } from '~/signup.ts'

export const POST: RequestHandler = async ({ request }) => {
  const values = Object.fromEntries(await request.formData())
  const parsed = signupSchema.safeParse(values)
  if (!parsed.success) return fail(400, { values, errors: Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])) })
  if (await users.has(parsed.data.email)) return fail(409, { values, errors: { email: 'That email already has an account.' } })
  await users.add(parsed.data)
  return redirect('/welcome', 303)
}

export function load({ posted }: LoadContext) {
  return { posted }
}
```
:::

```tscl
{{-- src/pages/signup.tscl, or a component it passes posted to --}}
<script lang="ts">
  import { form } from 'clarusjs/forms'
  const { posted } = defProps<{ posted?: { values: Partial<Signup>; errors: Record<string, string> } }>()
  let signup = state({ email: posted?.values.email ?? '', address: { city: posted?.values.address?.city ?? '' } })
  const f = form(signup, { schema: signupSchema })
  if (posted) f.setErrors(posted.errors)
</script>

<form method="post" [engine]="f">
  <div data-cl-field>
    <label for="email">Email</label> <input id="email" type="email" [(value)]="signup.email">
    <small data-cl-message [hidden]="!posted?.errors.email">{{ posted?.errors.email ?? '' }}</small>
  </div>
  …
</form>
```

- **A body that fails its schema** renders the page again at `400`, when it came from a form: the page's `load()` gets `posted`, with `values` (the body as sent, nested) and `errors` by dotted path, the paths the engine paints. A JSON body still gets the usual `400` problem JSON.
- **`fail(status, { values, errors })`** does the same from your own checks, for what only the server can tell ("that email has an account"). Called from an endpoint, it answers a `fetch()` with problem JSON holding the errors.
- **Anything else the handler returns is the answer:** a redirect after a post that worked (`303`), as with an endpoint.
- **The error is text in the page,** written in each field's message, so it's there without JavaScript. With JavaScript, `f.setErrors(posted.errors)` has the engine show the same errors, and the next submit is checked first.
- **The page's guards run first,** then `POST`, which is refused from another site (`403`) as an endpoint's write is. A static or client route answers `405`: it's built once, as files.
- **Don't put a password back.** `values` is what was sent: leave secrets out of what you give the fields.

Try it: [the sign-up demo](/demos/signup) posts to its own page. Leave the city empty, or use `taken@example.com`.

## Behind a proxy

A proxy that ends HTTPS (nginx, Caddy, a load balancer) passes the request on over `http://`. The server then thinks its address is `http://…`, while the browser posts from `https://…`, so every form post is refused as cross-site with a `403`. Tell the server its address with `ORIGIN` (or `clarusjs serve --origin`), or `site.url` in the clarusjs plugin:

```sh
ORIGIN=https://example.com clarusjs serve
```

When it refuses a write whose `Origin` differs from its own only by `http` and `https`, the server logs a hint, once, naming these settings. See [Node](/guide/deploy#node) in Deploying.

## Uploads

A form that sends files needs `enctype="multipart/form-data"`, as well as `method="post"`: without it, the browser sends only the file names.

```html
<form method="post" action="/api/avatar" enctype="multipart/form-data">
  <label for="file">Picture</label> <input id="file" name="file" type="file" accept="image/png, image/jpeg" required>
  <button>Upload</button>
</form>
```

The endpoint reads the file from `request.formData()` as a `File`, or from `body` with `defineHandler()`. Its size limit and the checks every upload needs are in [Uploads](/guide/uploads). In an island, send the same `FormData` with `fetch()` (`body: new FormData(form)`) to stay on the page, or with [`upload()`](/reference/fetch#upload) to show progress.
