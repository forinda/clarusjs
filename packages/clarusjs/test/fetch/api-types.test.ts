// #1594, checked by `pnpm typecheck`: Serialize<T> is what a value becomes once sent as JSON and read back, the type
// api() gives a defineHandler()'s answer. Without the generated endpoints, api() takes any route and answers any.
import { expect, expectTypeOf, test } from 'vitest'
import type { Serialize, api } from '../../src/fetch/index.ts'

test('Serialize: Dates become strings, Maps and Sets {}, functions and undefined leave objects (null in arrays)', () => {
  type In = { at: Date; n: number; maybe?: string; gone: undefined; fn: () => void; tags: Map<string, number>; list: (string | undefined)[]; nested: { on: Date }[] }
  expectTypeOf<Serialize<In>>().toEqualTypeOf<{ at: string; n: number; maybe?: string; tags: {}; list: (string | null)[]; nested: { on: string }[] }>()
  expectTypeOf<Serialize<unknown>>().toEqualTypeOf<unknown>()
  expectTypeOf<Serialize<any>>().toBeAny()
  expect(true).toBe(true)
})

test('without .clarusjs/endpoints.d.ts, api() takes any route and answers any', () => {
  expectTypeOf<Parameters<typeof api>[0]>().toEqualTypeOf<string>()
  expectTypeOf<Awaited<ReturnType<typeof api<'/anything', 'GET'>>>>().toBeAny()
  expect(true).toBe(true)
})

test('#1601: Serialize keeps tuples (each element serialized, undefined and functions as null); bigint is never', () => {
  expectTypeOf<Serialize<[string, Date, number]>>().toEqualTypeOf<[string, string, number]>()
  expectTypeOf<Serialize<readonly [number, undefined]>>().toEqualTypeOf<[number, null]>()
  expectTypeOf<Serialize<{ point: [number, number] }>>().toEqualTypeOf<{ point: [number, number] }>()
  expectTypeOf<Serialize<Date[]>>().toEqualTypeOf<string[]>()
  expectTypeOf<Serialize<{ n: bigint }>>().toEqualTypeOf<{ n: never }>()
  expect(true).toBe(true)
})

test('#1605 review: Serialize keeps a tuple with extra properties a tuple (JSON drops the properties), and optional and rest elements', () => {
  expectTypeOf<Serialize<[number] & { extra: string }>>().toEqualTypeOf<[number]>()
  expectTypeOf<Serialize<[string, number?]>>().toEqualTypeOf<[string, (number | null)?]>()
  expectTypeOf<Serialize<[Date, ...number[]]>>().toEqualTypeOf<[string, ...number[]]>()
  expect(true).toBe(true)
})

test('#1605 review: an interface extending Array serializes to an array (its methods kept), as Date[] does', () => {
  interface Dates extends Array<Date> {}
  expectTypeOf<Serialize<Dates>>().toEqualTypeOf<string[]>()
  expectTypeOf<Serialize<ReadonlyArray<Date>>>().toEqualTypeOf<string[]>()
  expect(true).toBe(true)
})
