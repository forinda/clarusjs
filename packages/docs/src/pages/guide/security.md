---
title: "Security: escaping and raw HTML"
group: "Site quality"
order: 4
description: "What clarusjs escapes and checks for you, what it uses as written (Markdown, slots filled from code, [use]), and how to show rich text safely."
---

# Security: escaping and raw HTML

<p class="td-lead">Data in a template is escaped and checked by default: it can show up as text and as attribute values, never as markup or script. A few places take HTML or run code as written; this page lists them, and how to put rich text on a page safely.</p>

## What is escaped and checked

| Where | What happens | More |
|---|---|---|
| `{{ value }}` text holes | escaped on the server (`<` becomes `&lt;`); in an island the browser writes a text node | [Holes](/guide/holes) |
| bound attributes, `[attr]` and `attr="{{ }}"` | escaped; the value can't end the attribute | [Attributes](/guide/attributes) |
| URL attributes (`href`, `src`, `action`…) | only relative URLs and `http:`, `https:`, `mailto:`, `tel:` (images also take raster `data:` and `blob:`); anything else becomes `about:invalid#unsafe` | [Safety](/guide/attributes#safety) |
| attributes that load a page or set what it may do (`srcdoc`, `<iframe src>`, `<base href>`…) | static only: binding one is a build error | [Safety](/guide/attributes#safety) |
| event handler attributes (`onclick`…) | can't be bound or spread: use `(click)` in an island | [Events](/guide/events) |
| `[style]` and `[style.prop]` | escaped; on the server, a value that could reach past its place (a `;`, a brace, a comment, a refused `url()`) is left out. In the browser, an island's values are written as they are | [Style](/guide/attributes#style) |
| `{{ }}` in a `<style>` | a build error: set a custom property with `[style.--x]` and read it with `var(--x)` | [Styles](/guide/styles) |
| island props and state | written into the page as data, escaped, and read back as data in the browser | [Islands](/guide/islands) |
| `h()` in server code | text children escaped and attributes checked as in a template; `on*`, `srcdoc` and tags such as `script` or `iframe` refused | [h()](/reference/server#h) |

`[innerHTML]`, `[outerHTML]`, `[textContent]` and `[innerText]` are build errors: a template has no way to insert a string as HTML.

Escaping keeps data from becoming markup; it doesn't make every value right for its place. A URL that passes the check can still point anywhere on the web, and a style value from a visitor still decides how its own properties look. And island props are written into the page, where anyone can read them: pass an island only what it may show.

## What is used as written

These take HTML or run code as you give them. Feed them only content you or your authors wrote.

- **Markdown pages.** [`@clarusjs/content`](/reference/content) keeps HTML written in a page as it is, and frontmatter `head` entries become tags in the page's `<head>`, scripts included. Template syntax in the Markdown (`{{ }}`, `@if`) stays text. See [Trust](/reference/content#trust).
- **Slots filled from code.** A component's `render(props, slots)` inserts a string slot as HTML, as it is: that's how `h()` passes its children, already escaped. Calling `render()` yourself (in a test, or server code), pass slot content you built, not data.
- **`[use]` behaviours.** The function gets the element itself and runs in the browser. Whatever it does is plain DOM code: `el.innerHTML = value` puts `value` in as HTML, unchecked.
- **Static attributes and inline scripts you write** in a template are yours, and stay as written.

## Links and redirects to other sites

The URL check stops `javascript:` and other schemes; it doesn't look at the host. `[href]="profile.website"` with `https://anything.example` is a working link to that site, as it should be for a link, and `redirect(to)` sends the visitor wherever `to` says, unchecked. What's left to you:

- **A redirect target from the request.** A sign-in page that sends the visitor back to `?next=` must check that `next` is on your own site, or anyone can make a link to your sign-in that ends on theirs (an open redirect, a phishing aid). Resolve it against the request and keep it only when the origin is yours:

  ```ts
  // src/pages/sign-in.load.ts: after a successful sign-in
  const back = (next: string | null, url: URL) => {
    const to = URL.parse(next ?? '/', url) // null for a value that isn't a URL at all
    return to?.origin === url.origin ? to.href : '/'
  }
  return redirect(back(url.searchParams.get('next'), url), 303)
  ```

  Resolving catches the forms a prefix check misses: `//other.site`, `/\other.site` and `https://other.site` all resolve to another origin and fall back to `/`. Redirect to the whole checked URL, not its path: `/.//other.site` resolves on your origin to the path `//other.site`, which a browser reads as another host.
- **Links in what visitors write** (a profile's website, a comment). Mark them `rel="ugc nofollow"` so search engines don't count them as your site's endorsement, and show the host where it matters, so a reader sees where the link goes before they follow it. `target="_blank"` already implies `noopener` in current browsers: the opened page can't reach yours through `window.opener`.

## Showing rich text

Text a visitor formats (a comment, a message, a profile) is HTML or a document you have to clean before it's shown. Two ways:

**The editor.** [`@clarusjs/editor`](/guide/editor-composer) stores a document, and on the server `validate()` keeps only what its extensions allow and refuses unsafe URLs; `renderHTML()` gives its HTML back with text and attributes escaped. See [On the server](/guide/editor-composer#on-the-server).

**A sanitizer in a `[use]` behaviour.** For HTML from elsewhere, clean it with a sanitizer such as [DOMPurify](https://github.com/cure53/DOMPurify) right before it goes in:

```tscl
{{-- components/rich-text.tscl --}}
<script lang="ts">
  import DOMPurify from 'dompurify'
  const { html } = defProps<{ html: string }>()
  const fill = (el: HTMLElement) => { el.innerHTML = DOMPurify.sanitize(html) }
</script>

<div class="prose" [use]="fill"></div>
```

- **It's an island,** and the content shows once it attaches: the server HTML has an empty `<div>`, so search engines and visitors without JavaScript see nothing there.
- **The HTML travels as a prop,** written into the page: it's the uncleaned string until the browser cleans it.
- **Clean it where it's written too.** Sanitize, or reject, when you store content, so everything that reads it later (an email, an API) gets the clean version.

Plain text with line breaks needs none of this: `{{ text }}` in an element with `white-space: pre-line` shows the breaks, escaped.

A [Content-Security-Policy](/guide/deploy#content-security-policy) adds a second line: with one, the browser refuses scripts from other origins and inline scripts the build didn't hash. The build hashes every inline script in the pages it renders, a Markdown page's included, so the policy doesn't stand in for trusting those pages' authors.
