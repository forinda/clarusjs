// #1104, checked by `pnpm typecheck`: cache keys typed by declaration merging (`interface Keys` in clarusjs/fetch).
// Declared here it would apply to the whole package, so the mapping is checked on a map of its own; the empty Keys
// leaves every key unknown[], as before.
import { expect, expectTypeOf, test } from 'vitest'
import type { CacheKey, CacheKeyFrom, KeyPrefix, KeyPrefixFrom } from '../../src/fetch/index.ts'

type Sample = { posts: [page: number]; user: [id: string]; all: [] }

test('a key is [name, ...its arguments]; a prefix is any start of one', () => {
  expectTypeOf<CacheKeyFrom<Sample>>().toEqualTypeOf<['posts', number] | ['user', string] | ['all']>()
  expectTypeOf<['posts']>().toMatchTypeOf<KeyPrefixFrom<Sample>>()
  expectTypeOf<['posts', number]>().toMatchTypeOf<KeyPrefixFrom<Sample>>()
  expectTypeOf<[]>().toMatchTypeOf<KeyPrefixFrom<Sample>>()
  expectTypeOf<['post']>().not.toMatchTypeOf<KeyPrefixFrom<Sample>>()
  expectTypeOf<['posts', string]>().not.toMatchTypeOf<KeyPrefixFrom<Sample>>()
  expect(true).toBe(true)
})

test('with Keys empty (nothing declared), keys stay unknown[]', () => {
  expectTypeOf<CacheKey>().toEqualTypeOf<unknown[]>()
  expectTypeOf<KeyPrefix>().toEqualTypeOf<unknown[]>()
  expect(true).toBe(true)
})

test('#1669 review: optional and rest arguments keep their shorter prefixes', () => {
  type Opt = { path: [root: string, ...parts: string[]]; posts: [page?: number] }
  expectTypeOf<['path']>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['path', 'r']>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['path', 'r', 'a', 'b']>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['posts']>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['posts', 2]>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<[]>().toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['path', 1]>().not.toMatchTypeOf<KeyPrefixFrom<Opt>>()
  expectTypeOf<['post']>().not.toMatchTypeOf<KeyPrefixFrom<Opt>>()
  // a key itself: complete, so ['path'] alone (no root) is not one
  expectTypeOf<['path']>().not.toMatchTypeOf<CacheKeyFrom<Opt>>()
  expectTypeOf<['posts']>().toMatchTypeOf<CacheKeyFrom<Opt>>()
  expect(true).toBe(true)
})
