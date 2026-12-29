// #2011, #2012: Vite's dev and preview servers over HTTPS (server.https: HTTP/2, and HTTP/1.1 through allowHTTP1).
// vite dev with server.https (how Vite serves HTTP/2): a page request from an HTTP/2 client.
import { execFileSync } from 'node:child_process'
import http2 from 'node:http2'
import https from 'node:https'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer, preview } from 'vite'
import { expect, test as base } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { app, build } from './sweep/h.ts'
// a self-signed certificate, made with openssl (skipped where it isn't installed)
let hasOpenssl = true
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }) } catch { hasOpenssl = false }
const test = hasOpenssl ? base : base.skip
function cert() {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-cert-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', resolve(dir, 'k.pem'), '-out', resolve(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' })
  return { key: readFileSync(resolve(dir, 'k.pem')), cert: readFileSync(resolve(dir, 'c.pem')) }
}
async function h2get(port: number, path: string) {
  const client = http2.connect(`https://localhost:${port}`, { rejectUnauthorized: false })
  try {
    return await new Promise<{ status: number; body: string }>((done, fail) => {
      const s = client.request({ ':path': path })
      let body = '', status = 0
      s.on('response', (h) => { status = Number(h[':status']) })
      s.setEncoding('utf8').on('data', (d) => { body += d }).on('end', () => done({ status, body })).on('error', fail)
    })
  } finally { client.close() }
}
const files = { 'src/pages/index.tscl': '<html><head><title>T</title></head><body><h1>Home</h1></body></html>' }
test('#2011 vite dev over HTTPS (HTTP/2): a page answers 200', async () => {
  const root = app(files)
  const server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()], server: { port: 0, https: cert() } })
  await server.listen()
  try {
    const port = (server.httpServer!.address() as { port: number }).port
    const r = await h2get(port, '/')
    expect(r.status).toBe(200)
    expect(r.body).toContain('Home')
  } finally { await server.close() }
}, 30_000)
test('#2011 vite preview over HTTPS (HTTP/2): a server route answers 200', async () => {
  const root = app({ ...files, 'src/pages/now.tscl': '<html><head><title>N</title></head><body><h1>Now</h1></body></html>' })
  await build(root, { routes: { '/now': 'server' } })
  const server = await preview({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ routes: { '/now': 'server' } })], preview: { port: 0, https: cert() } })
  try {
    const port = (server.httpServer.address() as { port: number }).port
    const r = await h2get(port, '/now')
    expect(r.status).toBe(200)
  } finally { await server.close() }
}, 60_000)
function h1(port: number, path: string, method: string, headers: Record<string, string>) {
  return new Promise<{ status: number; body: string; url?: string }>((done, fail) => {
    const req = https.request({ host: 'localhost', port, path, method, headers, rejectUnauthorized: false }, (res) => {
      let body = ''
      res.setEncoding('utf8').on('data', (d) => { body += d }).on('end', () => done({ status: res.statusCode!, body }))
    })
    req.on('error', fail)
    req.end(method === 'GET' ? undefined : 'x=1')
  })
}
test('#2012 vite dev over HTTPS (HTTP/1.1): a same-origin POST is not refused as cross-site; url.protocol is https:', async () => {
  const root = app({ ...files, 'src/pages/api/echo.ts': "export const POST = ({ request }) => new Response(new URL(request.url).protocol)\nexport const GET = ({ request }) => new Response(new URL(request.url).protocol)\n" })
  const server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()], server: { port: 0, https: cert() } })
  await server.listen()
  try {
    const port = (server.httpServer!.address() as { port: number }).port
    const origin = `https://localhost:${port}`
    const get = await h1(port, '/api/echo', 'GET', {})
    const post = await h1(port, '/api/echo', 'POST', { origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/x-www-form-urlencoded', cookie: 'a=1' })
    expect(get.body).toBe('https:')
    expect(post.status).toBe(200)
  } finally { await server.close() }
}, 30_000)
