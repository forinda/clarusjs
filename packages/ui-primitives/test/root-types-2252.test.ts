// #2252: every type in a root export's signature is importable from the root, not only from its subpath.
import { expectTypeOf, test } from 'vitest'
import type { DismissOptions, PositionOptions, RovingFocusOptions, ToastOptions, TypeaheadOptions } from '../src/index.ts'
import { dismiss, position, rovingFocus, toast, typeahead } from '../src/index.ts'

test('the behaviours\' option types come from the root', () => {
  expectTypeOf<RovingFocusOptions>().toEqualTypeOf<NonNullable<Parameters<typeof rovingFocus>[1]>>()
  expectTypeOf<TypeaheadOptions>().toEqualTypeOf<NonNullable<Parameters<typeof typeahead>[1]>>()
  expectTypeOf<DismissOptions>().toEqualTypeOf<NonNullable<Parameters<typeof dismiss>[1]>>()
  expectTypeOf<PositionOptions>().toEqualTypeOf<NonNullable<Parameters<typeof position>[2]>>()
  expectTypeOf<ToastOptions>().toMatchTypeOf<NonNullable<Parameters<typeof toast>[1]>>()
})
