// #2120 P2: renderDocument()'s document, without a build: views registered as the server entry does.
import { expect, test } from 'vitest'
import { engineViews, registerViews, registerViewStyles, renderDocument } from '../../src/server/views.ts'

const view = (html: string) => async () => ({ render: () => html })
registerViews({
  '/src/emails/head.tscl': view('<html><head><title>T</title></head><body><cl-head><meta name="x" content="y"></cl-head><p>B</p></body></html>\n'),
  '/src/emails/bare.tscl': view('<html><body><p>B</p></body></html>'),
  '/src/emails/bad.tscl': view('<p>B</p>'),
  '/src/emails/plain.tscl': view('<html lang="en"><body><p>é</p></body></html>'),
  ...engineViews({ '/src/emails/note.ejs': '<p>Note</p>' }, (t) => t),
})
registerViewStyles({
  '/src/emails/head.tscl': async () => ['p{color:red}', ''],
  '/src/emails/bare.tscl': async () => ['p{margin:0}'],
  '/src/emails/bad.tscl': async () => ['p::after{content:"</style><script>"}'],
})

test('a document view gets its <cl-head> tags and its <style> in its own head', async () => {
  expect(await renderDocument('emails/head', {})).toBe('<!doctype html>\n<html><head><title>T</title><meta name="x" content="y"><style>p{color:red}</style></head><body><p>B</p></body></html>')
})

test('one without a head gets one, with the charset the wrapped case has (#2236)', async () => {
  expect(await renderDocument('emails/bare', {})).toBe('<!doctype html>\n<html><head><meta charset="utf-8"><style>p{margin:0}</style></head><body><p>B</p></body></html>')
  expect(await renderDocument('emails/plain', {})).toBe('<!doctype html>\n<html lang="en"><head><meta charset="utf-8"></head><body><p>é</p></body></html>')
})

test('CSS can\'t close its <style> early', async () => {
  expect(await renderDocument('emails/bad', {})).toContain('<style>p::after{content:"<\\/style><script>"}</style>')
})

test('an engine\'s template is wrapped too, with no <style>, and transform() may be synchronous', async () => {
  expect(await renderDocument('emails/note', {}, { transform: (html) => html.replace('Note', 'Done') })).toBe('<!doctype html>\n<html><head><meta charset="utf-8"></head><body><p>Done</p></body></html>')
})
