// #14: island props and state survive the trip from server HTML to the browser.
import { expect, test, vi } from 'vitest'
import { decode, parse, stringify, table } from '../../src/runtime/serialize.ts'

const roundtrip = (v: unknown) => parse(stringify(v))

test('plain JSON values round-trip unchanged', () => {
  const v = { a: 1, b: 'x</script><b>', c: [true, null, { d: [] }] }
  expect(roundtrip(v)).toEqual(v)
})

test('Date, Map, Set, undefined, NaN, ±Infinity, -0 and BigInt round-trip', () => {
  const v = {
    when: new Date('2026-11-20T10:00:00.000Z'),
    map: new Map<unknown, unknown>([['a', 1], [2, new Set(['x'])]]),
    set: new Set([1, 'two']),
    missing: undefined,
    list: [undefined, NaN, Infinity, -Infinity],
    big: 12345678901234567890n,
  }
  const back = roundtrip(v) as typeof v
  expect(back.when).toBeInstanceOf(Date)
  expect(back.when.toISOString()).toBe('2026-11-20T10:00:00.000Z')
  expect(back.map).toBeInstanceOf(Map)
  expect([...back.map.keys()]).toEqual(['a', 2])
  expect(back.map.get(2)).toEqual(new Set(['x']))
  expect(back.set).toEqual(new Set([1, 'two']))
  expect('missing' in back).toBe(true)
  expect(back.missing).toBeUndefined()
  expect(back.list[0]).toBeUndefined()
  expect(back.list[1]).toBeNaN()
  expect(back.list.slice(2)).toEqual([Infinity, -Infinity])
  expect(Object.is(roundtrip(-0), -0)).toBe(true)
  expect(back.big).toBe(12345678901234567890n)
})

test('data that uses the tag key is not mistaken for a tag', () => {
  const v = { $cl: 'd', v: 'not a date', nested: { $cl: 'u' } }
  expect(roundtrip(v)).toEqual(v)
})

test('functions, symbols, class instances and cycles are rejected, naming the path', () => {
  expect(() => stringify({ a: { cb: () => 1 } })).toThrow(/a\.cb.*function/)
  expect(() => stringify({ s: Symbol('x') })).toThrow(/\bs\b.*symbol/)
  class Point { x = 1 }
  expect(() => stringify({ list: [new Point()] })).toThrow(/list\.0.*Point/)
  const loop: Record<string, unknown> = {}
  loop.self = loop
  expect(() => stringify(loop)).toThrow(/self.*circular/)
})

// A payload's `__proto__` key is dropped, as the encoder drops it: a decoded object's prototype is always
// Object.prototype, so no property can come from a prototype the payload chose.
test('a __proto__ key in a payload is dropped, never setting the decoded object\'s prototype', () => {
  const out = parse('{"a":1,"__proto__":{"isAdmin":true},"o":{"$cl":"o","v":{"$cl":1,"__proto__":{"x":1}}}}') as Record<string, any>
  expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
  expect(out.isAdmin).toBeUndefined()
  expect(Object.keys(out)).toEqual(['a', 'o'])
  expect(Object.getPrototypeOf(out.o)).toBe(Object.prototype)
  expect(out.o.x).toBeUndefined()
})

test('the encoder drops an own __proto__ key, with a warning in development', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubEnv('SSR', true)
  try {
    expect(stringify(JSON.parse('{"a":1,"__proto__":{"isAdmin":true}}'))).toBe('{"a":1}')
    stringify(JSON.parse('{"__proto__":1}'))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toMatch(/__proto__/)
  } finally {
    warn.mockRestore()
    vi.unstubAllEnvs()
  }
})

test('#837 P1: a reference reads its entry of the page table, decoded on each use into a fresh copy; entries may refer to earlier ones', async () => {
  const { table } = await import('../../src/runtime/serialize.ts')
  table([[1, 2], { list: { $cl: 'r', v: 0 }, at: { $cl: 'd', v: '2026-01-02T00:00:00.000Z' } }])
  const a = parse('{"rows":{"$cl":"r","v":0},"user":{"$cl":"r","v":1}}') as { rows: number[]; user: { list: number[]; at: Date } }
  const b = parse('{"rows":{"$cl":"r","v":0}}') as { rows: number[] }
  expect(a).toEqual({ rows: [1, 2], user: { list: [1, 2], at: new Date('2026-01-02') } })
  expect(a.rows).not.toBe(b.rows) // a fresh copy each time: changing one island's never changes another's
  table([])
})

test('#837 P1: the encoder writes a reference where ref() names an entry, and the value itself elsewhere', async () => {
  const { encodeWith } = await import('../../src/runtime/serialize.ts')
  const shared = { id: 1 }
  const refs = new Map<object, number>([[shared, 4]])
  expect(encodeWith({ a: shared, b: [shared], c: { id: 1 } }, (v) => refs.get(v))).toBe('{"a":{"$cl":"r","v":4},"b":[{"$cl":"r","v":4}],"c":{"id":1}}')
})

test('#1857 review: encodeWith() inside a ref callback keeps the outer callback: later siblings still refer', async () => {
  const { encodeWith } = await import('../../src/runtime/serialize.ts')
  const a = { text: 'a' }, b = { text: 'b' }
  const ref = (o: object) => {
    encodeWith(o, () => undefined) // a check that encodes the value again, as refIn() does
    return o === a ? 0 : o === b ? 1 : undefined
  }
  expect(encodeWith({ a, b }, ref)).toBe('{"a":{"$cl":"r","v":0},"b":{"$cl":"r","v":1}}')
})

test('#1890: a table reference is an index into the page table only, never another property of it', () => {
  table([{ a: 1 }])
  expect(decode({ $cl: 'r', v: 0 })).toEqual({ a: 1 })
  for (const v of ['constructor', 'length', '__proto__', '0', -1, 1.5, 7]) expect(decode({ $cl: 'r', v }), String(v)).toBe(undefined)
  table([])
})
