// The built output: what the sitemap reads from built pages, precompressed copies, rebuilding on changes
// (vite build --watch), and the progress a long build reports.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, watch as watchFs, writeFileSync } from 'node:fs'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'
import { resolve, sep } from 'node:path'

/** An attribute of a built <meta> or <link> in any valid form: "x", 'x' or unquoted (transformHead output isn't normalized). */
export function metaAttr(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined)
}

/**
 * A sitemap lastmod's time (ms), or NaN: a calendar date (2026-02-30 isn't one, though Date.parse rolls it over to
 * March 2), optionally with a time and a zone, as sitemaps allow.
 */
export function lastmodTime(value: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/.exec(value)
  if (!m) return NaN
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const day = new Date(Date.UTC(y, mo - 1, d))
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return NaN
  return Date.parse(m[4] ? value : `${value}T00:00:00Z`)
}


/**
 * Precompressed copies for self-hosted servers that serve them directly (nginx gzip_static/brotli_static, Caddy
 * precompressed): `x.html.br` and `x.html.gz` next to each text file, kept only when smaller than the original.
 */
/** Each file under `dir` (relative, with /) → a hash of its bytes: what the build checked, to tell a later change. */
export function fingerprint(dir: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = resolve(dir, file)
    if (statSync(path).isFile()) out.set(file.split(sep).join('/'), createHash('sha1').update(readFileSync(path)).digest('base64'))
  }
  return out
}

export function precompress(dir: string): void {
  for (const name of readdirSync(dir, { recursive: true }) as string[]) {
    if (!/\.(html|js|css|svg|json|xml)$/.test(name)) continue
    const file = resolve(dir, name)
    const data = readFileSync(file)
    const br = brotliCompressSync(data, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: data.length } })
    const gz = gzipSync(data, { level: 9 })
    if (br.length < data.length) writeFileSync(file + '.br', br)
    if (gz.length < data.length) writeFileSync(file + '.gz', gz)
  }
}

/**
 * vite build --watch: run `once` (the whole build) again after each change under src/ or public/, debounced and one
 * at a time. A failed rebuild is logged and the next change tries again. The watcher is on the builder (closable).
 */
export function watchApp(builder: { config: { root: string; logger: { info(m: string): void; error(m: string): void } } }, once: () => Promise<void>): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = Promise.resolve()
  const rebuild = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      running = running.then(once).then(
        () => builder.config.logger.info('clarusjs: rebuilt'),
        (err) => builder.config.logger.error(`clarusjs: rebuild failed: ${(err as Error)?.message ?? err}`),
      )
    }, 100)
  }
  const watchers = ['src', 'public'].filter((d) => existsSync(resolve(builder.config.root, d))).map((d) => watchFs(resolve(builder.config.root, d), { recursive: true }, rebuild))
  ;(builder as { clarusjsWatcher?: { close(): Promise<void> } }).clarusjsWatcher = {
    async close() {
      clearTimeout(timer)
      for (const w of watchers) w.close()
      await running
    },
  }
}

// What a long build is doing while it does it (a large site sat silent for three minutes before Vite's first line).
// A phase says nothing for its first second, so small builds stay quiet. Then, on a terminal, one line rewritten in
// place; in CI logs, a line at each tenth or every 5 seconds. At the end, the line is cleared and the time given.
const QUIET_MS = 1000
const REDRAW_MS = 100
const CI_EVERY_MS = 5000

// tty: rewrite one line (default: stdout is a terminal, CI unset). live: false when another writer (Vite) owns it.
export type ProgressOptions = { logger: { info(message: string): void }; tty?: boolean; live?: boolean; now?: () => number; write?: (text: string) => void }
// tick(item): one more done. done(summary): the phase is over; returns how long it took (ms).
export type Progress = { tick(item?: string): void; done(summary?: string): number }

/** '350ms', '4.2s', '1m 4s'. */
export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

/** A phase of `total` items (0: not known) called `label`. */
export function progress(label: string, total: number, options: ProgressOptions): Progress {
  const now = options.now ?? (() => performance.now())
  const tty = options.tty ?? (!!process.stdout.isTTY && !process.env.CI)
  const live = options.live ?? true
  const write = options.write ?? ((text: string) => { process.stdout.write(text) })
  const start = now()
  let count = 0
  let drawn = false
  let lastDraw = -Infinity
  let lastLine = -Infinity
  let lastTenth = -1
  // total 0: not known up front (a walk finding files as it goes): the count alone
  const line = (item?: string) => `clarusjs ▸ ${label} ${count}${total > 0 ? `/${total}` : ''}${item ? ` ${item}` : ''}`
  return {
    tick(item) {
      count++
      const t = now()
      if (t - start < QUIET_MS) return
      if (tty) {
        if (!live || t - lastDraw < REDRAW_MS) return
        const columns = process.stdout.columns || 100
        write(`\r\x1b[2K${line(item).slice(0, columns - 1)}`)
        drawn = true
        lastDraw = t
        return
      }
      const tenth = total > 0 ? Math.floor((count * 10) / total) : 0
      if (lastLine === -Infinity || tenth > lastTenth || t - lastLine >= CI_EVERY_MS) {
        options.logger.info(line(item))
        lastLine = t
        lastTenth = tenth
      }
    },
    done(summary) {
      const took = now() - start
      if (drawn) write('\r\x1b[2K')
      if (took >= QUIET_MS) options.logger.info(`clarusjs ✓ ${label}${summary ? `: ${summary}` : ` ${count}`} in ${duration(took)}`)
      return took
    },
  }
}
