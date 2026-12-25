// #825 P6: with classMerge, a server render passes each top-level element's class, its own and the one a parent
// passed, through the app's merger (setClassMerge, as the server entry registers it), e.g. tailwind-merge's.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { mergeClass, setClassMerge } from '../../src/runtime/server.ts'
import { importCode } from '../helpers.ts'

afterEach(() => setClassMerge(undefined))
const card = '<p class="px-2 text-sm">x</p>\n'
const page = "@import card from './card.tscl'\n<div><card class=\"px-4\" /><card /></div>\n"
const build = async (classMerge: boolean, id: string) => {
  const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 1), classMerge }).code
  return (await importCode(server(page, 'page.tscl'), id, { './card.tscl': server(card, 'card.tscl') }, true)) as { render: () => string }
}
// a stand-in for tailwind-merge: a later px-N wins over an earlier one
const merger = (own: string, passed: string) => [...own.split(' ').filter((c) => !(c.startsWith('px-') && passed.split(' ').some((p) => p.startsWith('px-')))), ...passed.split(' ')].join(' ')

test('#825 P6: the merger decides a top-level element\'s class when a parent passes one', async () => {
  setClassMerge(merger)
  const html = (await build(true, 'cm1')).render()
  expect(html).toContain('<p class="text-sm cl-c-c px-4">x</p>')
  expect(html).toContain('<p class="px-2 text-sm cl-c-c">x</p>') // none passed: as written
})

test('#825 P6: without the option, or without a merger registered, the classes join as written', async () => {
  setClassMerge(merger)
  expect((await build(false, 'cm2')).render()).toContain('<p class="px-2 text-sm cl-c-c px-4">x</p>')
  setClassMerge(undefined)
  expect((await build(true, 'cm3')).render()).toContain('<p class="px-2 text-sm cl-c-c px-4">x</p>')
  expect(mergeClass('a b', undefined)).toBe('a b')
})
