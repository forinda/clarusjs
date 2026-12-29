// #1912: <pre>{{ v }}</pre> keeps a line break v starts with: the HTML parser drops one right after <pre>.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

test('#1912: a line break the value starts with survives the parser', async () => {
  const { render } = await importCode(compile('<script lang="ts">const { v } = defProps<{ v: string }>()</script>\n<div><pre>{{ v }}</pre><listing>{{ v }}</listing><pre>\nwritten</pre></div>', { file: 'p.tscl', target: 'server' }).code, 'pre-nl')
  const html = render({ v: '\nline' }) as string
  expect(html).toContain('<pre>\n\nline</pre>')
  expect(html).toContain('<listing>\n\nline</listing>')
  expect(html).toContain('<pre>\nwritten</pre>') // written text: as the author wrote it
})
