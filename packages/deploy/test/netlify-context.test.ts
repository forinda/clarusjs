// #2162: the generated function passes Netlify's context on as the request's platform, so waitUntil() (and an app's
// own code) reaches context.waitUntil().
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'
import clarusjs from 'clarusjs/vite'
import netlify from '../src/netlify.ts'
import { site } from './helpers.ts'

test("adapter 'netlify': the function's context is the platform, and waitUntil() reaches it", async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/signup.ts': "import { waitUntil } from 'clarusjs/server'\nexport function POST({ platform }) { waitUntil(Promise.resolve()); return Response.json({ site: platform?.context?.site?.name ?? null }) }",
  }, 'clarus-netlify-context-')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [netlify(), clarusjs()] })).buildApp()
  const fn = (await import(pathToFileURL(resolve(root, '.netlify/v1/functions/clarusjs-server.mjs')).href)) as { default: (r: Request, context: unknown) => Promise<Response> }
  const context = { site: { name: 'demo' }, waitUntil: vi.fn() }
  const answer = await fn.default(new Request('https://site.example/api/signup', { method: 'POST' }), context)
  expect(await answer.json()).toEqual({ site: 'demo' })
  expect(context.waitUntil).toHaveBeenCalledOnce()
}, 120_000)
