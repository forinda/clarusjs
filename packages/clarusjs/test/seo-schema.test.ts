// schema(): structured data of any schema.org type, built step by step, with the checks the typed helpers make
// (absolute URLs, real dates, people), for the types clarusjs/seo has no helper for (Event, FAQPage, Recipe…).
import { expect, expectTypeOf, test } from 'vitest'
import { compile } from '../src/compiler/index.ts'
import { json } from '../src/runtime/html.ts'
import { importCode } from './helpers.ts'
import { schema } from '../src/seo.ts'

const context = 'https://schema.org'

test('a type and its fields, each step checked: urls absolute, dates as ISO strings, people typed', () => {
  const event = schema('Event')
    .set('name', 'Launch night')
    .date('startDate', new Date('2027-02-01T18:00:00Z'))
    .date('endDate', '2027-02-01T22:00')
    .url('url', 'https://example.com/launch')
    .url('image', ['https://example.com/a.png', 'https://example.com/b.png'])
    .person('performer', ['Ada', { name: 'Grace', url: 'https://example.com/grace' }])
    .set('location', schema('Place').set('name', 'Nairobi').set('address', 'Kenyatta Ave'))
  expect(event.build()).toEqual({
    '@context': context,
    '@type': 'Event',
    name: 'Launch night',
    startDate: '2027-02-01T18:00:00.000Z',
    endDate: '2027-02-01T22:00',
    url: 'https://example.com/launch',
    image: ['https://example.com/a.png', 'https://example.com/b.png'],
    performer: [{ '@type': 'Person', name: 'Ada' }, { '@type': 'Person', name: 'Grace', url: 'https://example.com/grace' }],
    location: { '@type': 'Place', name: 'Nairobi', address: 'Kenyatta Ave' }, // nested: no @context of its own
  })
})

test('it is JSON as it is: head.jsonLd and a {{ }} hole take the builder, no build() needed', () => {
  const faq = schema('FAQPage').set('mainEntity', [
    schema('Question').set('name', 'Is it fast?').set('acceptedAnswer', schema('Answer').set('text', 'Yes')),
  ])
  expect(JSON.parse(json(faq))).toEqual({
    '@context': context,
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: 'Is it fast?', acceptedAnswer: { '@type': 'Answer', text: 'Yes' } }],
  })
})

test('schema(type, fields) is the shortcut: each field as set() takes it, then the builder goes on', () => {
  const recipe = schema('Recipe', { name: 'Chapati', recipeYield: 8, datePublished: new Date('2027-01-01T00:00:00Z') }).url('url', 'https://example.com/chapati')
  expect(recipe.build()).toEqual({ '@context': context, '@type': 'Recipe', name: 'Chapati', recipeYield: 8, datePublished: '2027-01-01T00:00:00.000Z', url: 'https://example.com/chapati' })
})

test('each step makes a new builder: a shared base stays as it was', () => {
  const base = schema('Event').set('organizer', schema('Organization').set('name', 'Acme'))
  const a = base.set('name', 'A')
  const b = base.set('name', 'B')
  expect([a.build().name, b.build().name, 'name' in base.build()]).toEqual(['A', 'B', false])
})

test('an undefined value is left out, as in the typed helpers; a later set() of a name replaces it', () => {
  const maybe: string | undefined = undefined
  expect(schema('Thing').set('description', maybe).url('url', undefined).set('name', 'x').set('name', 'y').build()).toEqual({ '@context': context, '@type': 'Thing', name: 'y' })
})

test('a mistake names the field: a relative url, a date that is none, a reserved or empty name, a bad type', () => {
  expect(() => schema('Event').url('url', '/launch')).toThrow('clarusjs/seo: Event.url "/launch" is relative: JSON-LD needs absolute URLs (https://…)')
  expect(() => schema('Event').url('image', ['https://example.com/a.png', 'b.png'])).toThrow('Event.image[1] "b.png" is relative')
  expect(() => schema('Event').date('startDate', 'soon')).toThrow('clarusjs/seo: Event.startDate "soon" is not an ISO 8601 date (2027-02-01, or 2027-02-01T18:00:00Z)')
  expect(() => schema('Event').set('startDate', new Date('nope'))).toThrow('clarusjs/seo: Event.startDate is an invalid Date')
  expect(() => schema('Event').set('location', schema('Place').url('url', 'x'))).toThrow('Place.url "x" is relative')
  expect(() => schema('Event').set('@type', 'Place')).toThrow('clarusjs/seo: Event: @type and @context are set by schema(), not set()')
  expect(() => schema('Event').set('', 1)).toThrow('clarusjs/seo: Event: a field needs a name')
  expect(() => schema('')).toThrow('clarusjs/seo: schema() needs a schema.org type, like schema(\'Event\')')
  expect(() => schema('Event').set('when', (() => 1) as never)).toThrow('clarusjs/seo: Event.when is a function: JSON-LD takes text, numbers, booleans, dates, objects, builders and arrays of them')
})

test('@id links things: set() takes it like any field', () => {
  expect(schema('Person').set('@id', 'https://example.com/#ada').set('name', 'Ada').build()['@id']).toBe('https://example.com/#ada')
})

test('types: the result has the fields set, dates as strings, nested builders as their objects', () => {
  const built = schema('Event').set('name', 'x').date('startDate', new Date()).set('location', schema('Place').set('name', 'N')).build()
  expectTypeOf(built['@type']).toEqualTypeOf<'Event'>()
  expectTypeOf(built.name).toEqualTypeOf<string>()
  expectTypeOf(built.startDate).toEqualTypeOf<string>()
  expectTypeOf(built.location).toEqualTypeOf<{ '@type': 'Place'; name: string }>()
})

test('in a page: a {{ }} hole in a JSON-LD script writes the builder as its JSON, escaped', async () => {
  const src = `<script lang="ts">\nconst { event } = defProps<{ event: object }>()\n</script>\n<div><script type="application/ld+json">{{ event }}</script></div>\n`
  const { render } = (await importCode(compile(src, { file: 'p.tscl', target: 'server' }).code, 'seo-hole', {}, true)) as { render: (p: object) => string }
  const html = render({ event: schema('Event').set('name', '</script><b>') })
  expect(html).toContain('{"@context":"https://schema.org","@type":"Event","name":"\\u003c/script\\u003e\\u003cb\\u003e"}')
})

// #2164 review: the output type says what the JSON holds, and a built object is the caller's own
test('types: Dates and builders inside objects are converted; undefined fields are optional or gone; people by input', () => {
  const place = schema('Place').set('name', 'Hall')
  const maybe = undefined as string | undefined
  const who = [] as string | string[]
  const b = schema('Event')
    .set('details', { when: new Date(0), where: place, note: maybe })
    .date('endDate', undefined)
    .date('startDate', maybe)
    .set('sub', maybe)
    .person('performer', who)
    .build()
  expectTypeOf(b.details.when).toEqualTypeOf<string>()
  expectTypeOf(b.details.where).toEqualTypeOf<{ '@type': 'Place'; name: string }>()
  expectTypeOf(b.details).toEqualTypeOf<{ when: string; where: { '@type': 'Place'; name: string }; note?: string }>()
  expectTypeOf<'endDate' extends keyof typeof b ? true : false>().toEqualTypeOf<false>()
  expectTypeOf(b.startDate).toEqualTypeOf<string | undefined>()
  expectTypeOf(b.sub).toEqualTypeOf<string | undefined>()
  expectTypeOf(b.performer).toEqualTypeOf<{ '@type': 'Person'; name: string; url?: string } | { '@type': 'Person'; name: string; url?: string }[]>()
  expectTypeOf(schema('Event', { name: maybe }).build().name).toEqualTypeOf<string | undefined>()
  expect(b).not.toHaveProperty('endDate')
})

test('build() and toJSON() give objects of their own: changing one changes no builder', () => {
  const base = schema('Event').set('location', schema('Place').set('name', 'Hall')).set('tags', ['a'])
  const a = base.set('name', 'A')
  const out = a.build() as { location: { name: string }; tags: string[] }
  out.location.name = 'Changed'
  out.tags.push('b')
  ;(a.toJSON() as { location: { name: string } }).location.name = 'Also'
  expect(base.build()).toMatchObject({ location: { name: 'Hall' }, tags: ['a'] })
  expect(a.build()).toMatchObject({ location: { name: 'Hall' }, tags: ['a'] })
})
