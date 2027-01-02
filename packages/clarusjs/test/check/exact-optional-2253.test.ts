// #2253: generated optional members take undefined too, so an app under exactOptionalPropertyTypes can pass
// `maybe: string | undefined` to href() and render().
import { expect, test } from 'vitest'
import { routesDeclaration, viewsDeclaration } from '../../src/check/generate.ts'

test('routes.d.ts: an optional catch-all takes undefined', () => {
  expect(routesDeclaration(['src/pages/files/[[...path]].tscl'])).toContain('"/files/[[...path]]": { path?: string | undefined }')
})

test("views.d.ts: an optional input, and the root's attributes, take undefined", () => {
  const out = viewsDeclaration([{ file: 'src/components/counter-box.tscl', source: '<script lang="ts">\n  const { step = 1 } = defProps<{ step?: number }>()\n</script>\n<p>{{ step }}</p>' }])
  expect(out).toContain('step?: (number) | undefined')
  expect(out).toContain('id?: string | undefined;')
})
