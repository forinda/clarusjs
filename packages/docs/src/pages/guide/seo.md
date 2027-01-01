---
title: "SEO"
group: "Build & deploy"
order: 5
description: "Titles and descriptions, canonical URLs and social cards, the sitemap and robots.txt, and structured data with clarusjs/seo."
---

# SEO

<p class="td-lead">Pages are HTML from the server, so search engines read them as visitors do. This guide covers what to add on top, most of it from one plugin option, <code>site</code>.</p>

## Titles and descriptions

A page sets its own title and description in `<cl-head>`, anywhere in its template. The tags move into the `<head>`:

```tscl [src/pages/pricing.tscl]
<cl-head>
  <title>Pricing</title>
  <meta name="description" content="Plans for teams of every size, billed monthly or yearly." />
</cl-head>

<h1>Pricing</h1>
```

The plugin's `head.titleTemplate` wraps the document's title, so `'%s · Acme'` makes it `Pricing · Acme`. A title a page sets in its `<cl-head>` is wrapped too {since=0.38.0}: `<title>Pricing</title>` becomes `Pricing · Acme`, and `<title template="false">` keeps one as written (a home page's, say). Before 0.38 a page's title was used as written unless it had `template`. A layout's `<cl-head>` title is used as written; add `template` to wrap it. Its `head.tags` go on every page unless the page has its own tag with the same key. A Markdown page sets `title` and `description` in its frontmatter. See [the head option](/reference/vite-plugin#head).

The server moves `<cl-head>` into the `<head>` once, as it renders the page. In an interactive component (one with a `<script>` or an `@model`), what's in its `<cl-head>` is rendered then and not updated in the browser: a bound `[content]` gets its first value {since=0.43.1}, and a `{{ }}` from the script in its `<title>` is an error. Keep an island's `<cl-head>` at the top of its template, not in an `@if`, `@for` or `@await`, whose branches the browser renders again: there `clarusjs check` and the build warn {since=0.44.1}.

A `<script>` in a page's `<cl-head>` runs when the page loads in full, not when the [client router](/guide/client-routes) or [fragment navigation](/guide/fragment-navigation) shows the page: those put in its tags, not its head scripts. Code that has to run on every page goes in the layout's `<head>` (it runs once, on the first load), and code for one page in an island or a `[use]` behaviour, which attach on each visit.

## Canonical URLs and social cards

Give the plugin the site's public address:

```ts [vite.config.ts]
clarusjs({ site: { url: 'https://acme.example', name: 'Acme', image: '/og.png' } })
```

Every page then gets a canonical link and social cards: Open Graph and Twitter tags made from its title, its description, its URL and an image. The image is the page's own `og:image`, or `site.image`. Images are made absolute, and a relative card image without `site` fails the build, so a card never breaks silently. See [the site option](/reference/vite-plugin#site).

### One URL per page {since=0.42.0}

A page's URL has no trailing slash: `/guide/stores`, never `/guide/stores/`. The canonical link, the sitemap and the links in pages all use that form. If a host answered the other form too, or redirected the page to it, search engines would see two URLs and pick one themselves. Every build keeps it to one:

- **Each page is also written as `<path>.html`,** next to `<path>/index.html`. Netlify, Cloudflare Pages and GitHub Pages then serve `/guide/stores` itself and redirect `/guide/stores/` to it, with no host plugin.
- **[`clarusjs serve`](/guide/deploy#node) and `vite preview` redirect** (301) the slash form, a page's `<path>.html` copy and its own `index.html` to the page. Server routes keep their method: a write isn't redirected.
- **On [Vercel](/guide/deploy#vercel)**, the slash form is a 308 to the page.
- **A page answering with an error status** (`status(404)` in its `load()`, or `error()`) gets `<meta name="robots" content="noindex">` and no canonical or `og:url`, as every status page does (`src/pages/404.tscl`, `500.tscl`, `403.tscl`…, which are also left out of the sitemap) {since=0.43.1}.
- **A page's fragment and a client route's data** (`index.frag.html`, `__data.json`) are sent with `X-Robots-Tag: noindex`, so they're never indexed apart from the page. robots.txt doesn't block them, so crawlers still follow the page's links.

The site's root keeps its slash (`/`, or `/docs/` under a base). Write internal links without the slash, as the build does. A site that used to answer the slash form should resubmit its sitemap in Google Search Console after deploying, so the old URLs are dropped.

## Sitemap and robots.txt

With `site.url` set, `vite build` writes `sitemap.xml` and `robots.txt` on its own. `robots.txt` allows every crawler and points at the sitemap, unless `public/robots.txt` exists. Crawlers read `robots.txt` only at the root of a host: under a base such as `/docs/` it's written at `/docs/robots.txt`, so copy it (or its `Sitemap:` line) to the root of the site that serves `/docs/`. A page with `<meta name="robots" content="noindex">` (or `content="none"`) is left out of the sitemap; one in a comment doesn't count {since=0.43.1}. The sitemap lists every static page, under the site URL and the base.

**Dates.** Each page's `lastmod` is the last commit that changed its source file (`.tscl` or Markdown) or its `.load.ts`. List mechanical commits (a reformat, a rename sweep) in `.git-blame-ignore-revs` and they date nothing {since=0.45.0}. A shallow clone, GitHub Actions' default, gets no git dates and a warning: fetch the full history (`fetch-depth: 0`). A sitemap index dates each sitemap file by its newest page. A page whose content changes without a commit to its file (it reads data, say) sets its own date:

```tscl
<cl-head>
  <meta name="sitemap:lastmod" content="2026-11-01" />
</cl-head>
```

**Leaving pages out.** By path with the plugin's `exclude` (`'/legal'`, `'/tags/*'` for one segment, `'/drafts/**'` for any depth). A page leaves itself out with `<meta name="sitemap" content="false">` in its `<cl-head>`, and a `noindex` page is left out on its own. The markers are removed from the built page.

```ts [vite.config.ts]
clarusjs({ site: { url: 'https://acme.example' }, sitemap: { exclude: ['/legal', '/drafts/**'] } })
```

**Images.** Each page's images are listed with it, in Google's image extension, as absolute URLs (a CDN's too), so they're found with their page. Decorative images (`alt=""`) aren't listed. `sitemap: { images: false }` leaves them all out.

**Server and client routes.** The build can't list pages it doesn't write. Add them with `include`, a list of paths or a function returning one. The function may be async, to read them from a database while the site builds:

```ts [vite.config.ts]
clarusjs({
  site: { url: 'https://acme.example' },
  routes: { '/shop/*': 'server' },
  sitemap: { include: async () => (await products()).map((p) => `/shop/${p.slug}`) },
})
```

**Translations.** A translated page lists its versions with `<link rel="alternate" hreflang="…">` in its `<cl-head>`. The sitemap repeats them for each URL, as search engines ask.

**Size.** Past 50,000 URLs (or 50 MB), the build splits the sitemap into `sitemap-1.xml`, `sitemap-2.xml`… and `sitemap.xml` becomes their index, so `robots.txt` and search consoles keep one address. `sitemap: false` turns the sitemap off, and `robots: false` turns off `robots.txt`. See [the sitemap option](/reference/vite-plugin#sitemap) for every detail.

## Markdown pages

A Markdown page (from [`@clarusjs/content`](/docs-sites/markdown-pages)) sets the same things in its frontmatter:

```md [src/pages/blog/launch.md]
---
title: We launched
description: What's in the first release, and what's next.
image: /cards/launch.png
lastmod: 2026-11-20
jsonLd:
  "@context": https://schema.org
  "@type": Article
  headline: We launched
  datePublished: 2026-11-20
head:
  - [link, { rel: alternate, hreflang: fr, href: /fr/blog/launch }]
---
```

| Key | What it does |
|---|---|
| `title`, `description` | passed to the page's layout, which writes them into the head, as the docs theme does. `title` defaults to the first heading's text. A page with no layout of its own (`layout: false`, or only folder layouts) gets them in its head instead, the title with the site's title template |
| `titleTemplate: false` | the title as written, without the site's template |
| `image` | the page's social card image (`og:image`), made absolute with `site` |
| `lastmod` | the page's date in the sitemap, over its last commit's |
| `sitemap: false` | leaves the page out of the sitemap |
| `jsonLd` | structured data: an object or a list, written as JSON-LD scripts |
| `head` | any other tags: `[meta, { name: robots, content: noindex }]`, a canonical or `hreflang` link |

See [Markdown](/docs-sites/head-and-seo) for the rest of the frontmatter.

## Structured data

Structured data tells search engines what a page is: an article with its author and date, a product with its price, the trail of pages above it. Write it as JSON-LD with `clarusjs/seo`, whose typed builders fill in schema.org's `@context` and `@type` for you:

```tscl [src/pages/blog/[slug].tscl]
<script lang="ts">
  import { article, breadcrumbs } from 'clarusjs/seo'
  const { post } = defProps<{ post: { title: string; date: string; author: string; url: string } }>()
</script>

<script type="application/ld+json">{{ article({ headline: post.title, datePublished: post.date, author: post.author, url: post.url }) }}</script>
<script type="application/ld+json">{{ breadcrumbs([{ name: 'Blog', url: 'https://acme.example/blog' }, { name: post.title, url: post.url }]) }}</script>

<h1>{{ post.title }}</h1>
```

A JSON-LD script takes one `{{ }}` hole holding the whole value. It's written as JSON, safe inside the script even when the data contains `</script>`.

| Builder | For |
|---|---|
| `article({ headline, datePublished, dateModified?, author?, image?, description?, url? })` | a post or article. Authors may be names or `{ name, url }`, and dates may be `Date` objects |
| `breadcrumbs([{ name, url }, …])` | the trail to a page, outermost first |
| `product({ name, offers?: { price, currency, availability? }, rating?: { value, count }, brand?, sku?, image?, description? })` | a product. `availability` is `'InStock'`, `'OutOfStock'`, `'PreOrder'`… |
| `organization({ name, url, logo?, sameAs? })` | who is behind the site |
| `website({ name, url })` | the site itself |
| `schema(type)` {since=0.46.0} | any other type, a field at a time: `schema('Event').set('name', 'Launch').date('startDate', when).url('url', link)`. See [`schema()`](/reference/seo#schema) |

URLs must be absolute (`https://…`), because search engines ignore relative ones. A relative one is an error that names the field. For data on every page, pass a builder's result to the plugin's `head.jsonLd`:

```ts [vite.config.ts]
import { organization } from 'clarusjs/seo'

clarusjs({ head: { jsonLd: organization({ name: 'Acme', url: 'https://acme.example', logo: 'https://acme.example/logo.png' }) } })
```

The builders are plain functions that run where the page renders. They add nothing to the browser's JavaScript. For a type they don't cover, write the object yourself in the same hole. A Markdown page puts it in its frontmatter's `jsonLd` ([above](#markdown-pages)). Google's [Rich Results Test](https://search.google.com/test/rich-results) shows what a page's data qualifies for.

## Checklist

- `site.url` is set: canonical URLs, social cards, the sitemap and `robots.txt` follow.
- Pages answer at one URL, without a trailing slash (see [One URL per page](#one-url-per-page)).
- Every page has its own `<title>` and description.
- Pages that shouldn't be found have `noindex`.
- Moved pages have [redirects](/guide/routing#redirects), so old links and rankings carry over.
- Pages are fast: see [Performance](/guide/performance).
