// A card image's size from its header (#852·4): PNG, JPEG, WebP and GIF, the formats social sites take. Build time only,
// on a file in public/, so og:image:width and og:image:height need no configuration. undefined for anything else (an
// SVG, which no social site shows) or a file cut short: the card then goes without a size, as before.
import { readFileSync } from 'node:fs'
import { relative, resolve, isAbsolute } from 'node:path'
import type { SiteOptions } from '../server/head.ts'

export function imageSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const at = (i: number) => bytes[i] ?? -1
  const be16 = (i: number) => (at(i) << 8) | at(i + 1)
  const le16 = (i: number) => at(i) | (at(i + 1) << 8)
  const le24 = (i: number) => le16(i) | (at(i + 2) << 16)
  const be32 = (i: number) => ((at(i) << 24) | (at(i + 1) << 16) | (at(i + 2) << 8) | at(i + 3)) >>> 0
  const text = (i: number, n: number) => String.fromCharCode(...bytes.subarray(i, i + n))
  const ok = (width: number, height: number) => (width > 0 && height > 0 && bytes.length > 0 ? { width, height } : undefined)
  // PNG: the signature, then IHDR first
  if (be32(0) === 0x89504e47 && text(12, 4) === 'IHDR' && bytes.length >= 24) return ok(be32(16), be32(20))
  // GIF: the logical screen
  if (text(0, 3) === 'GIF' && bytes.length >= 10) return ok(le16(6), le16(8))
  // WebP: lossy (VP8 ), lossless (VP8L) or extended (VP8X)
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    const kind = text(12, 4)
    if (kind === 'VP8X' && bytes.length >= 30) return ok(le24(24) + 1, le24(27) + 1)
    if (kind === 'VP8L' && bytes.length >= 25) {
      const b = (at(21) | (at(22) << 8) | (at(23) << 16) | (at(24) << 24)) >>> 0
      return ok((b & 0x3fff) + 1, ((b >>> 14) & 0x3fff) + 1)
    }
    if (kind === 'VP8 ' && bytes.length >= 30) return ok(le16(26) & 0x3fff, le16(28) & 0x3fff)
    return undefined
  }
  // JPEG: walk the segments to the first start-of-frame (baseline, progressive and the rest, not DHT, JPG or DAC)
  if (at(0) === 0xff && at(1) === 0xd8) {
    let i = 2
    while (i + 9 < bytes.length) {
      if (at(i) !== 0xff) return undefined
      const marker = at(i + 1)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return ok(be16(i + 7), be16(i + 5))
      i += 2 + be16(i + 2)
    }
  }
  return undefined
}

/**
 * The site options as the server gets them: site.image with the width and height of its file in public/ filled in
 * when they're left out (a path under `base` reads the file without it). A full URL, a file that isn't there or isn't
 * an image, and set values stay as they are.
 */
export function siteImage(site: SiteOptions | undefined, publicDir: string | false | undefined, base = '/'): SiteOptions | undefined {
  const image = site?.image
  if (!site || !image || !publicDir) return site
  const given = typeof image === 'string' ? { url: image } : image
  if ((given.width && given.height) || !/^\/(?!\/)/.test(given.url)) return site
  // A URL under the site's base, as templates write it, is the file without it (#1872 review)
  const path = given.url.replace(/[?#].*$/, ''), prefix = base.replace(/\/$/, '')
  const file = resolve(publicDir, (prefix && path.startsWith(prefix + '/') ? path.slice(prefix.length) : path).slice(1))
  const inside = relative(publicDir, file)
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return site
  let size: ReturnType<typeof imageSize>
  try { size = imageSize(readFileSync(file)) } catch { return site }
  // each one left out, filled in (a set width or height stays)
  return size ? { ...site, image: { ...given, width: given.width ?? size.width, height: given.height ?? size.height } } : site
}
