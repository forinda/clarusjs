// Each adapter keeps the plugin rules (clarusjs/plugin/testing): shape, name, hostFiles, the seal, same output twice.
import { expect, test } from 'vitest'
import { checkPlugin } from 'clarusjs/plugin/testing'
import cloudflare from '../src/cloudflare.ts'
import cpanel from '../src/cpanel.ts'
import netlify from '../src/netlify.ts'
import vercel from '../src/vercel.ts'
import { site } from './helpers.ts'

const pages = {
  'src/pages/index.tscl': '<h1>Home</h1>',
  'src/pages/docs/[...slug].tscl': '@input slug: string\n<h1>{{ slug }}</h1>',
}

test.each([['netlify', netlify], ['vercel', vercel], ['cloudflare', cloudflare], ['cpanel', cpanel]] as const)('%s passes checkPlugin', async (_, make) => {
  await expect(checkPlugin(make(), { site: site(pages), clarusjs: { routes: { '/docs/*': 'server' } } })).resolves.toBeUndefined()
}, 300_000)
