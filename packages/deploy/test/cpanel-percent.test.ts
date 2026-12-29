// #2052, #2053: a % in what .htaccess writes is the literal character, in headers and in redirect targets.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { parseHeaders } from '../../clarusjs/src/vite/headers.ts'
import { htaccess } from '../src/cpanel.ts'

test('#2052 cpanel .htaccess: a % in a header value is written as mod_headers\' literal %%', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'probe-cpanel-'))
  const rules = parseHeaders('/about\n  Link: </fonts/a%20b.woff2>; rel=preload\n')
  const out = htaccess({ client: dir, base: '/', readHeaders: () => rules })
  expect(out).toContain('Header always append Link "</fonts/a%%20b.woff2>; rel=preload" env=CL_H0')
})

test('#2053 cpanel .htaccess: a redirect target with percent-escapes reaches Location unchanged', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'probe-cpanel-'))
  writeFileSync(resolve(dir, '_redirects'), '/old /my%20page 301\n')
  const out = htaccess({ client: dir, base: '/', readHeaders: () => [] })
  const rule = out.split('\n').find((l) => l.includes('my'))!
  // %2 is a RewriteCond back-reference, and without NE mod_rewrite escapes the % again
  expect(rule).toMatch(/\[R=301,(NE,L|L,NE)\]$/)
  expect(rule).not.toMatch(/[^\\]%\d/)
  expect(rule).toBe('RewriteRule ^ /my\\%20page [R=301,NE,L]')
})
