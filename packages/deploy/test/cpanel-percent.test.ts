// #2052: a % in what .htaccess writes is the literal character.
import { mkdtempSync } from 'node:fs'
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
