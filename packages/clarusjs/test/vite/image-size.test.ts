// #852·4: the build reads a local card image's size from its header (PNG, JPEG, WebP, GIF), with no dependency.
import { deflateSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { imageSize } from '../../src/vite/image-size.ts'

const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const le16 = (n: number) => [n & 255, n >>> 8]
const le24 = (n: number) => [n & 255, (n >>> 8) & 255, n >>> 16]

test('PNG: the IHDR chunk', () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...be32(1200), ...be32(630), 8, 6, 0, 0, 0, ...deflateSync(Buffer.alloc(0)).subarray(0, 4)])
  expect(imageSize(png)).toEqual({ width: 1200, height: 630 })
})

test('JPEG: the first SOF marker, after other segments', () => {
  const app0 = [0xff, 0xe0, 0, 16, ...Array(14).fill(0)]
  const sof = [0xff, 0xc0, 0, 17, 8, 630 >> 8, 630 & 255, 1200 >> 8, 1200 & 255, 3, ...Array(9).fill(0)]
  expect(imageSize(Uint8Array.from([0xff, 0xd8, ...app0, ...sof]))).toEqual({ width: 1200, height: 630 })
  // progressive (SOF2) too
  const sof2 = [...sof]; sof2[1] = 0xc2
  expect(imageSize(Uint8Array.from([0xff, 0xd8, ...sof2]))).toEqual({ width: 1200, height: 630 })
})

test('WebP: VP8X, VP8L and VP8', () => {
  const riff = (chunk: number[]) => Uint8Array.from([...'RIFF'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [...'WEBP'].map((c) => c.charCodeAt(0)), chunk))
  const fourcc = (s: string) => [...s].map((c) => c.charCodeAt(0))
  expect(imageSize(riff([...fourcc('VP8X'), 10, 0, 0, 0, 0, 0, 0, 0, ...le24(1199), ...le24(629)]))).toEqual({ width: 1200, height: 630 })
  const bits = (1200 - 1) | ((630 - 1) << 14)
  expect(imageSize(riff([...fourcc('VP8L'), 5, 0, 0, 0, 0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255]))).toEqual({ width: 1200, height: 630 })
  expect(imageSize(riff([...fourcc('VP8 '), 10, 0, 0, 0, 0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(1200), ...le16(630)]))).toEqual({ width: 1200, height: 630 })
})

test('GIF: the logical screen size', () => {
  expect(imageSize(Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(le16(1200), le16(630))))).toEqual({ width: 1200, height: 630 })
})

test('anything else, or a cut-off file: undefined, never a throw', () => {
  expect(imageSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeUndefined()
  expect(imageSize(Uint8Array.from([137, 80, 78, 71]))).toBeUndefined()
  expect(imageSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 200]))).toBeUndefined()
})

test('siteImage: a public/ file\'s size fills in what site.image leaves out; set values, remote and missing files stay as they are', async () => {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { resolve } = await import('node:path')
  const { siteImage } = await import('../../src/vite/image-size.ts')
  const pub = mkdtempSync(resolve(tmpdir(), 'clarus-public-'))
  mkdirSync(resolve(pub, 'img'))
  writeFileSync(resolve(pub, 'img/og.gif'), Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(le16(1200), le16(630))))
  const site = { url: 'https://x.test' }
  expect(siteImage({ ...site, image: '/img/og.gif' }, pub)).toEqual({ ...site, image: { url: '/img/og.gif', width: 1200, height: 630 } })
  expect(siteImage({ ...site, image: { url: '/img/og.gif?v=2', alt: 'Logo' } }, pub)).toEqual({ ...site, image: { url: '/img/og.gif?v=2', alt: 'Logo', width: 1200, height: 630 } })
  expect(siteImage({ ...site, image: { url: '/img/og.gif', width: 10, height: 5 } }, pub)!.image).toEqual({ url: '/img/og.gif', width: 10, height: 5 })
  expect(siteImage({ ...site, image: 'https://cdn.test/og.png' }, pub)!.image).toBe('https://cdn.test/og.png')
  expect(siteImage({ ...site, image: '/missing.png' }, pub)!.image).toBe('/missing.png')
  // a path that climbs out of public/ reads nothing
  expect(siteImage({ ...site, image: '/../../etc/passwd' }, pub)!.image).toBe('/../../etc/passwd')
  expect(siteImage(undefined, pub)).toBeUndefined()
  // #1872 review: a set width or height stays, the other filled in; a URL under the base reads the file without it
  expect(siteImage({ ...site, image: { url: '/img/og.gif', width: 10 } }, pub)!.image).toEqual({ url: '/img/og.gif', width: 10, height: 630 })
  expect(siteImage({ ...site, image: { url: '/img/og.gif', height: 5 } }, pub)!.image).toEqual({ url: '/img/og.gif', width: 1200, height: 5 })
  expect(siteImage({ ...site, image: '/docs/img/og.gif' }, pub, '/docs/')!.image).toEqual({ url: '/docs/img/og.gif', width: 1200, height: 630 })
  expect(siteImage({ ...site, image: '/img/og.gif' }, pub, '/docs/')!.image).toEqual({ url: '/img/og.gif', width: 1200, height: 630 })
})
