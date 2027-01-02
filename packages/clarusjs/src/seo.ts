// Structured data (#606): schema.org objects as JSON-LD, typed, for a page's
// <script type="application/ld+json">{{ article({ … }) }}</script> or the plugin's head.jsonLd. Plain functions
// returning plain objects: nothing reaches the browser unless a page writes it.

type Thing<T extends string> = { '@context': 'https://schema.org'; '@type': T }
/**
 * A person, by name or with a link.
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export type PersonInput = string | { name: string; url?: string }

const thing = <T extends string>(type: T): Thing<T> => ({ '@context': 'https://schema.org', '@type': type })
const absolute = (where: string, url: string): string => {
  if (!/^https?:\/\//i.test(url)) throw new Error(`clarusjs/seo: ${where} "${url}" is relative: JSON-LD needs absolute URLs (https://…)`)
  // and one with a host (#2232: https:// alone passed)
  if (!URL.canParse(url) || !new URL(url).host) throw new Error(`clarusjs/seo: ${where} "${url}" is not a URL`)
  return url
}
const urls = (where: string, value: string | string[]): string | string[] => (Array.isArray(value) ? value.map((u, i) => absolute(`${where}[${i}]`, u)) : absolute(where, value))
// ISO 8601 as schema.org reads it: a date, or a date and time with an optional offset
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/
// iso: schema()'s date(), which takes only ISO 8601 strings (#2232: Date.parse reads 'Tuesday 5'); the other helpers
// keep what Date.parse reads, as they always have
const date = (where: string, value: string | Date, iso = false): string => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error(`clarusjs/seo: ${where} is an invalid Date`) // toISOString() would throw a RangeError naming no field (#1958)
    return value.toISOString()
  }
  if (iso && !ISO.test(value)) throw new Error(`clarusjs/seo: ${where} "${value}" is not an ISO 8601 date (2027-02-01, or 2027-02-01T18:00:00Z)`)
  if (Number.isNaN(Date.parse(value))) throw new Error(`clarusjs/seo: ${where} "${value}" is not a date`)
  return value
}
const person = (where: string, p: PersonInput) => (typeof p === 'string' ? { '@type': 'Person', name: p } : { '@type': 'Person', name: p.name, ...(p.url ? { url: absolute(`${where}.url`, p.url) } : {}) })
// Only the fields given: undefined ones are left out of the JSON.
const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/**
 * An article or blog post. People may be names; dates may be Date objects (written as ISO strings).
 * @example
 * <script type="application/ld+json">{{ article({ headline: title, datePublished: date, author: 'Ada' }) }}</script>
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export function article(a: { headline: string; datePublished: string | Date; dateModified?: string | Date; author?: PersonInput | PersonInput[]; image?: string | string[]; description?: string; url?: string }) {
  return defined({
    ...thing('Article'),
    headline: a.headline,
    datePublished: date('article.datePublished', a.datePublished),
    dateModified: a.dateModified === undefined ? undefined : date('article.dateModified', a.dateModified),
    author: a.author === undefined ? undefined : Array.isArray(a.author) ? a.author.map((p, i) => person(`article.author[${i}]`, p)) : person('article.author', a.author),
    image: a.image === undefined ? undefined : urls('article.image', a.image),
    description: a.description,
    url: a.url === undefined ? undefined : absolute('article.url', a.url),
  })
}

/**
 * The trail to a page, outermost first: each step's name and absolute URL.
 * @example
 * <script type="application/ld+json">{{ breadcrumbs([{ name: 'Docs', url: 'https://example.com/docs' }]) }}</script>
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export function breadcrumbs(steps: { name: string; url: string }[]) {
  // An empty BreadcrumbList is an error to search engines (#1958)
  if (!steps.length) throw new Error('clarusjs/seo: breadcrumbs([]) has no steps: a BreadcrumbList needs at least one (leave it out on a page with none)')
  return {
    ...thing('BreadcrumbList'),
    itemListElement: steps.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, item: absolute(`breadcrumbs[${i}].url`, s.url) })),
  }
}

/**
 * A product, with an offer (price, currency, availability) and a rating.
 * @example
 * <script type="application/ld+json">{{ product({ name, offers: { price: 49.5, currency: 'EUR', availability: 'InStock' } }) }}</script>
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export function product(p: {
  name: string
  description?: string
  image?: string | string[]
  sku?: string
  brand?: string
  offers?: { price: number | string; currency: string; availability?: 'InStock' | 'OutOfStock' | 'PreOrder' | 'BackOrder' | 'Discontinued'; url?: string }
  rating?: { value: number; count: number }
}) {
  return defined({
    ...thing('Product'),
    name: p.name,
    description: p.description,
    image: p.image === undefined ? undefined : urls('product.image', p.image),
    sku: p.sku,
    brand: p.brand === undefined ? undefined : { '@type': 'Brand', name: p.brand },
    offers: p.offers === undefined ? undefined : defined({
      '@type': 'Offer',
      price: p.offers.price,
      priceCurrency: p.offers.currency,
      availability: p.offers.availability === undefined ? undefined : `https://schema.org/${p.offers.availability}`,
      url: p.offers.url === undefined ? undefined : absolute('product.offers.url', p.offers.url),
    }),
    aggregateRating: p.rating === undefined ? undefined : { '@type': 'AggregateRating', ratingValue: p.rating.value, reviewCount: p.rating.count },
  })
}

/**
 * The organization behind a site: its name, address, logo and profiles elsewhere (`sameAs`).
 * @example
 * import clarusjs from 'clarusjs/vite'
 * clarusjs({ head: { jsonLd: organization({ name: 'Acme', url: 'https://acme.example' }) } })
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export function organization(o: { name: string; url: string; logo?: string; sameAs?: string[] }) {
  return defined({
    ...thing('Organization'),
    name: o.name,
    url: absolute('organization.url', o.url),
    logo: o.logo === undefined ? undefined : absolute('organization.logo', o.logo),
    sameAs: o.sameAs === undefined ? undefined : o.sameAs.map((u, i) => absolute(`organization.sameAs[${i}]`, u)),
  })
}

/**
 * The site itself: its name and address (search engines show the name).
 * @example
 * import clarusjs from 'clarusjs/vite'
 * clarusjs({ head: { jsonLd: website({ name: 'Acme docs', url: 'https://acme.example/docs/' }) } })
 * @stability stable
 * @see https://clarusjs.com/guide/seo#structured-data
 */
export function website(w: { name: string; url: string }) {
  return { ...thing('WebSite'), name: w.name, url: absolute('website.url', w.url) }
}

type Flat<X> = { [K in keyof X]: X[K] }
/**
 * What a value becomes in the JSON: a Date its ISO string, a builder its object, text and numbers widened, a plain
 * object field by field (#2164 review). Distributes over unions, so `undefined` stays where it was.
 */
type Out<V> = V extends Date ? string
  : V extends SchemaBuilder<infer T, infer P> ? Flat<{ '@type': T } & P>
  : V extends readonly (infer E)[] ? Out<E>[]
  : V extends string ? string : V extends number ? number : V extends boolean ? boolean
  : V extends Person ? Person // person()'s, already as written
  : V extends object ? Fields_<V>
  : V
/** An object's fields in the JSON: one that can be undefined is optional (undefined ones are dropped), one that is, gone. */
type Fields_<F> = Flat<
  { [K in keyof F as undefined extends F[K] ? never : K]: Out<F[K]> } &
  { [K in keyof F as undefined extends F[K] ? ([F[K]] extends [undefined] ? never : K) : never]?: Out<Exclude<F[K], undefined>> }
>
/** P with field K set to V: required, optional when V can be undefined, removed when it is undefined. */
type With<P, K extends string, V> = Flat<Omit<P, K> & Fields_<{ [k in K]: V }>>
/** V's defined part as To, its undefined kept (what date() and person() write). */
type As<V, To> = V extends undefined ? undefined : To
type Person = { '@type': 'Person'; name: string; url?: string }
/**
 * A value `set()` takes: text, a number, a boolean, a Date (written as its ISO string), another builder (nested,
 * without its own `@context`), a plain object, or an array of them.
 * @stability experimental
 * @see https://clarusjs.com/reference/seo#schema
 */
export type SchemaValue = string | number | boolean | null | Date | SchemaBuilder<string, object> | { readonly [k: string]: SchemaValue | undefined } | readonly SchemaValue[]

/**
 * Structured data of any schema.org type, a field at a time, as `schema()` returns it. Each step returns a new
 * builder (a shared base stays as it was), and a value left `undefined` is left out. It is JSON as it is: pass it to
 * `head.jsonLd` or write it in a `<script type="application/ld+json">` hole; `build()` gives the plain object.
 * @stability experimental
 * @see https://clarusjs.com/reference/seo#schema
 */
export interface SchemaBuilder<T extends string, P extends object = {}> {
  /** A field, as it is: text, numbers, booleans, Dates (checked, as ISO strings), other builders and arrays of them. */
  set<K extends string, V extends SchemaValue | undefined>(name: K, value: V): SchemaBuilder<T, With<P, K, V>>
  /** A field that holds an absolute URL, or several: a relative one throws, naming the field. */
  url<K extends string, V extends string | readonly string[] | undefined>(name: K, value: V): SchemaBuilder<T, With<P, K, V>>
  /** A field that holds a date: a Date (written as ISO) or an ISO 8601 string (`2027-02-01`, `2027-02-01T18:00:00Z`), written as given. */
  date<K extends string, V extends string | Date | undefined>(name: K, value: V): SchemaBuilder<T, With<P, K, As<V, string>>>
  /** A field that holds people: names, or `{ name, url }`. */
  person<K extends string, V extends PersonInput | readonly PersonInput[] | undefined>(name: K, value: V): SchemaBuilder<T, With<P, K, V extends readonly unknown[] ? Person[] : As<V, Person>>>
  /** The object, with its `@context`. */
  build(): Flat<Thing<T> & P>
  /** The same object: `JSON.stringify()` calls it. */
  toJSON(): Flat<Thing<T> & P>
}

const BUILT = Symbol('clarusjs/seo schema')
type Fields = Readonly<Record<string, unknown>>
type Made = { [BUILT]: { type: string; fields: Fields } }

// Each value as the JSON holds it, checked where it's given; `where` names it in an error (Event.startDate).
// seen: the objects and lists above this value (#2232: a cycle named no field)
function value(where: string, v: unknown, seen: object[] = []): unknown {
  if (v === undefined) throw new Error(`clarusjs/seo: ${where} is undefined: leave it out of the list`) // only a list's item gets here
  if (typeof v === 'object' && v !== null && seen.includes(v)) throw new Error(`clarusjs/seo: ${where} refers to itself: JSON-LD is a tree`)
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`clarusjs/seo: ${where} is ${v}: JSON has no such number`)
    return v
  }
  if (v instanceof Date) return date(where, v)
  if (Array.isArray(v)) return v.map((x, i) => value(`${where}[${i}]`, x, [...seen, v]))
  if (typeof v === 'object' && BUILT in v) return nested((v as Made)[BUILT])
  if (typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) {
    if (Object.hasOwn(v, '__proto__')) throw new Error(`clarusjs/seo: ${where}: a field named __proto__ is refused`)
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, value(`${where}.${k}`, x, [...seen, v])]))
  }
  throw new Error(`clarusjs/seo: ${where} is ${typeof v === 'object' ? 'an object of a class' : `a ${typeof v}`}: JSON-LD takes text, numbers, booleans, dates, objects, builders and arrays of them`)
}
const nested = ({ type, fields }: { type: string; fields: Fields }) => ({ '@type': type, ...fields })

function builder(type: string, fields: Fields): SchemaBuilder<string, object> {
  const put = (name: string, v: unknown) => {
    if (!name) throw new Error(`clarusjs/seo: ${type}: a field needs a name`)
    if (name === '@type' || name === '@context') throw new Error(`clarusjs/seo: ${type}: @type and @context are set by schema(), not set()`)
    if (name === '__proto__') throw new Error(`clarusjs/seo: ${type}: a field named __proto__ is refused`) // it set the prototype: dropped (#2232)
    const next = { ...fields }
    delete next[name] // a later step replaces a field, and moves it last, as the JSON shows it
    if (v !== undefined) next[name] = v
    return builder(type, next)
  }
  // a copy of its own (#2164 review): changing what build() gives changes no builder; fields are plain data by now
  const built = () => structuredClone({ ...thing(type), ...fields })
  return {
    [BUILT]: { type, fields },
    set: (name: string, v: unknown) => put(name, v === undefined ? v : value(`${type}.${name}`, v)),
    url: (name: string, v: string | readonly string[] | undefined) => put(name, v === undefined ? v : urls(`${type}.${name}`, v as string | string[])),
    date: (name: string, v: string | Date | undefined) => put(name, v === undefined ? v : date(`${type}.${name}`, v, true)),
    person: (name: string, v: PersonInput | readonly PersonInput[] | undefined) =>
      put(name, v === undefined ? v : Array.isArray(v) ? v.map((p, i) => person(`${type}.${name}[${i}]`, p)) : person(`${type}.${name}`, v as PersonInput)),
    build: built,
    toJSON: built,
  } as Made & SchemaBuilder<string, object> as SchemaBuilder<string, object>
}

/**
 * Structured data of any schema.org type, for the ones with no helper here (Event, FAQPage, Recipe, LocalBusiness…):
 * a builder, each field checked as it's set (absolute URLs, real dates, people), or `schema(type, fields)` to start
 * from fields, each taken as `set()` takes it.
 * @example
 * schema('Event')
 *   .set('name', 'Launch night')
 *   .date('startDate', new Date('2027-02-01T18:00:00Z'))
 *   .url('url', 'https://example.com/launch')
 *   .set('location', schema('Place').set('name', 'Nairobi'))
 * @stability experimental
 * @see https://clarusjs.com/reference/seo#schema
 */
export function schema<T extends string>(type: T): SchemaBuilder<T>
export function schema<T extends string, F extends Record<string, SchemaValue | undefined>>(type: T, fields: F): SchemaBuilder<T, Fields_<F>>
export function schema(type: string, fields: Record<string, SchemaValue | undefined> = {}): SchemaBuilder<string, object> {
  if (typeof type !== 'string' || !type) throw new Error("clarusjs/seo: schema() needs a schema.org type, like schema('Event')")
  let b = builder(type, {})
  for (const [name, v] of Object.entries(fields)) b = b.set(name, v) as SchemaBuilder<string, object>
  return b
}
