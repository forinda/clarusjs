---
title: "clarusjs/seo"
group: "APIs"
order: 11
description: "clarusjs/seo: typed builders for schema.org structured data (JSON-LD): article, breadcrumbs, product, organization and website."
---

# clarusjs/seo {since=0.17.0}

Builders for structured data, written as JSON-LD: each fills in schema.org's `@context` and `@type`, and drops the fields you leave out. How to use them in a page and on every page: [SEO, structured data](/guide/seo#structured-data).

```tscl
<script lang="ts">
  import { article } from 'clarusjs/seo'
  const { post } = defProps<{ post: { title: string; date: string; url: string } }>()
</script>
<script type="application/ld+json">{{ article({ headline: post.title, datePublished: post.date, url: post.url }) }}</script>
```

URLs must be absolute (`https://…`), because search engines ignore relative ones: a relative one is an error naming the field. For data on every page, pass a builder's result to the plugin's [`head.jsonLd`](/reference/vite-plugin#head).

## article()

```ts
function article(a: { headline: string; datePublished: string | Date; dateModified?: string | Date; author?: PersonInput | PersonInput[]; image?: string | string[]; description?: string; url?: string }): object
type PersonInput = string | { name: string; url?: string }
```

An article or blog post. Authors may be names or `{ name, url }`; dates may be `Date` objects, written as ISO strings.

## breadcrumbs()

```ts
function breadcrumbs(steps: { name: string; url: string }[]): object
```

The trail to a page, outermost first: each step's name and absolute URL.

## product()

```ts
function product(p: {
  name: string
  description?: string
  image?: string | string[]
  sku?: string
  brand?: string
  offers?: { price: number | string; currency: string; availability?: 'InStock' | 'OutOfStock' | 'PreOrder' | 'BackOrder' | 'Discontinued'; url?: string }
  rating?: { value: number; count: number }
}): object
```

A product, with an offer (price, currency, availability) and a rating.

## organization()

```ts
function organization(o: { name: string; url: string; logo?: string; sameAs?: string[] }): object
```

The organization behind a site: its name, address, logo, and its profiles elsewhere (`sameAs`).

```ts
clarusjs({ head: { jsonLd: organization({ name: 'Acme', url: 'https://acme.example' }) } })
```

## website()

```ts
function website(w: { name: string; url: string }): object
```

The site itself: its name and address. Search engines show the name.
