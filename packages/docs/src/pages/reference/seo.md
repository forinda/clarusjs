---
title: "clarusjs/seo"
group: "APIs"
order: 11
description: "clarusjs/seo: typed builders for schema.org structured data (JSON-LD): article, breadcrumbs, product, organization, website, and schema() for any other type."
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

## schema() {since=0.46.0}

```ts
function schema<T extends string>(type: T, fields?: Record<string, SchemaValue | undefined>): SchemaBuilder<T>

interface SchemaBuilder<T, P> {
  set(name: string, value: SchemaValue | undefined): SchemaBuilder<T, P & …>   // as it is
  url(name: string, value: string | string[] | undefined): SchemaBuilder<T, P & …>   // absolute URLs
  date(name: string, value: string | Date | undefined): SchemaBuilder<T, P & …>   // a real date
  person(name: string, value: PersonInput | PersonInput[] | undefined): SchemaBuilder<T, P & …>
  build(): { '@context': 'https://schema.org'; '@type': T } & P
  toJSON(): { '@context': 'https://schema.org'; '@type': T } & P
}
type SchemaValue = string | number | boolean | null | Date | SchemaBuilder | { [k: string]: SchemaValue } | SchemaValue[]
```

Any other schema.org type (`Event`, `FAQPage`, `Recipe`, `LocalBusiness`…), a field at a time. Stable {since=0.48.0}, with `SchemaBuilder` and `SchemaValue`.

```ts
import { schema } from 'clarusjs/seo'

const launch = schema('Event')
  .set('name', 'Launch night')
  .date('startDate', new Date('2027-02-01T18:00:00Z'))
  .url('url', 'https://acme.example/launch')
  .person('performer', ['Ada', { name: 'Grace', url: 'https://acme.example/grace' }])
  .set('location', schema('Place').set('name', 'Nairobi'))
```

- **Checked as it's set:** `url()` refuses a relative URL or one with no host, `date()` a string that isn't ISO 8601 (`2027-02-01`, `2027-02-01T18:00:00Z`), and `set()` a value JSON can't hold (a function, a class instance, `NaN`, a value that refers to itself, `undefined` in a list, a field named `__proto__`), each naming the field (`Event.url`). A `Date` given to `set()` is written as its ISO string.
- **Nested:** a builder set as a field is written without its own `@context`. Plain objects and arrays work too.
- **Left out:** a value that's `undefined`, as the other builders do; setting a name again replaces it. `@type` and `@context` are the builder's; `@id` is set like any field.
- **Each step is a new builder:** a base shared by several pages stays as it was.
- **JSON as it is:** pass it to [`head.jsonLd`](/reference/vite-plugin#head) or write it in a `<script type="application/ld+json">` hole, with no `build()`; `build()` gives the plain object, typed by the fields set.
- **`schema(type, fields)`** starts from fields, each taken as `set()` takes it, and goes on as a builder: `schema('Recipe', { name: 'Chapati', recipeYield: 8 }).url('url', …)`.
