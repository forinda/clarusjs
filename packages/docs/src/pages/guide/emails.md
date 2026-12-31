---
title: "Emails"
group: "Server & APIs"
order: 10
description: "Write an email as a .tscl view, render it as a whole document with its CSS using renderDocument(), inline the CSS with juice, and send it from server code."
---

# Emails {since=0.44.5}

<p class="td-lead">An email is a view: a <code>.tscl</code> file with components and a <code>&lt;style&gt;</code>, rendered on the server. <code>renderDocument()</code> renders it as a whole HTML document, its CSS in one <code>&lt;style&gt;</code>, ready to inline and send.</p>

## Write the email

A view anywhere under `src/` outside the page folders, with components like any other. Its `<cl-head>` gives the head its tags:

<<< @/src/emails/receipt.tscl [src/emails/receipt.tscl]

<<< @/src/components/email-button.tscl [src/components/email-button.tscl]

Use a plain `<style>`. `<style scoped>` compiles to the browser's `@scope`, which most email clients ignore.

## Render it

[`renderDocument()`](/reference/server#renderdocument) renders it by name, typed by its inputs, here in an endpoint:

<<< @/src/pages/api/demo-document.ts [src/pages/api/demo-document.ts]

[`/api/demo-document?name=Ada&total=$12`](/api/demo-document?name=Ada&total=$12) renders it on this site: a doctype, the title in the head, the receipt's and its button's CSS in one `<style>`, and the body.

An email runs no JavaScript, so a view that renders an island is refused, with an error naming it. Render the state it would show as HTML instead.

## Inline the CSS

Many email clients drop a `<style>` in the head, or parts of it. An inliner moves each rule onto the elements it matches. `transform` gets the whole document last, so [juice](https://github.com/Automattic/juice) fits there:

```ts
import juice from 'juice'
import { renderDocument } from 'clarusjs/views'

const html = await renderDocument('emails/receipt', { name, total }, { transform: (html) => juice(html) })
// <a class="email-button …" href="…" style="background: #0b5; color: #fff; …">See your order</a>
```

## Send it

Hand the HTML to your mail provider's API, from an [endpoint](/guide/api-routes), a page's `POST` or [scheduled work](/guide/scheduled-work). The key stays on the server:

```ts
await fetch('https://api.example-mail.test/send', {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.MAIL_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify({ to, subject: 'Your receipt', html }),
})
```

## In another template language

A [template engine](/guide/template-engines)'s view renders as a document too: `renderDocument('emails/welcome', data)` wraps an EJS email the same way, with the CSS the template writes itself.
