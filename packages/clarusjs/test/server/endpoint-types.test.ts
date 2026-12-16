// #1593, checked by `pnpm typecheck`: endpoint()'s handler is typed from its schemas; query and params schemas must
// accept strings; with a response schema, the handler returns that data or a Response.
import { expect, expectTypeOf, test } from 'vitest'
import { z } from 'zod'
import { endpoint } from '../../src/server/handler.ts'

test('the handler gets params, query and body typed by their schemas', () => {
  const e = endpoint({ params: z.object({ id: z.coerce.number() }), query: z.object({ tag: z.array(z.string()).optional() }), body: z.object({ name: z.string() }) }, ({ params, query, body }) => {
    expectTypeOf(params).toEqualTypeOf<{ id: number }>()
    expectTypeOf(query.tag).toEqualTypeOf<string[] | undefined>()
    expectTypeOf(body).toEqualTypeOf<{ name: string }>()
    return { ok: true }
  })
  const plain = endpoint({}, ({ params, query, body }) => {
    expectTypeOf(params).toEqualTypeOf<Record<string, string>>()
    expectTypeOf(query).toEqualTypeOf<Record<string, string | string[]>>()
    expectTypeOf(body).toEqualTypeOf<undefined>()
    return null
  })
  expect([e, plain]).toHaveLength(2)
})

test('query and params schemas must accept strings', () => {
  const ok = [
    endpoint({ query: z.object({ n: z.coerce.number(), s: z.string(), a: z.array(z.string()), b: z.stringbool() }) }, () => null),
    endpoint({ params: z.object({ id: z.coerce.number() }) }, () => null),
    // #1597 review: a string enum takes strings too
    endpoint({ query: z.object({ status: z.enum(['draft', 'published']).optional() }), params: z.object({ kind: z.enum(['a', 'b']) }) }, () => null),
  ]
  // @ts-expect-error a query schema must accept strings
  const query = endpoint({ query: z.object({ n: z.number() }) }, () => null)
  // @ts-expect-error a params schema must accept strings
  const params = endpoint({ params: z.object({ id: z.number() }) }, () => null)
  expect([...ok, query, params]).toHaveLength(5)
})

test('with a response schema, the handler returns that data or a Response', () => {
  const ok = endpoint({ response: z.object({ id: z.number() }) }, () => ({ id: 1 }))
  const raw = endpoint({ response: z.object({ id: z.number() }) }, () => new Response())
  // @ts-expect-error the data must match the response schema
  const wrong = endpoint({ response: z.object({ id: z.number() }) }, () => ({ id: 'x' }))
  expect([ok, raw, wrong]).toHaveLength(3)
})
