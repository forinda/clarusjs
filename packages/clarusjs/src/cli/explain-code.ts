// `clarusjs explain CL0004` (#2076): an error code's explanation, from the package's errors/ folder (shipped with it, so
// it works offline), as `rustc --explain` does. The same files are the docs site's /errors/<code> pages.
import { existsSync, readFileSync } from 'node:fs'
import { CODES, type Code } from '../compiler/codes.ts'

/** Whether a command-line argument is an error code rather than a route: CL and four digits, any case. */
export const isCode = (arg: string | undefined): arg is string => !!arg && /^cl\d{4}$/i.test(arg)

const URL_BASE = 'https://clarusjs.com/errors/'

export function explainCode(arg: string): { exitCode: 0 | 1; text: string; json: string } {
  const code = arg.toUpperCase() as Code
  // errors/ sits beside src/ and dist/ in the package: this file is src/cli/ or dist/cli/
  const file = new URL(`../../errors/${code}.md`, import.meta.url)
  if (!isCode(arg) || !Object.hasOwn(CODES, code) || !existsSync(file)) {
    return { exitCode: 1, text: `${arg} is not a clarusjs error code: they are CL and four digits, listed at ${URL_BASE.slice(0, -1)}`, json: '{}' }
  }
  const source = readFileSync(file, 'utf8')
  const front = /^---\n([\s\S]*?)\n---\n+/.exec(source)
  const since = front && /^since: (.+)$/m.exec(front[1]!)?.[1]
  const page = `${source.slice(front?.[0].length ?? 0).trimEnd()}\n\n${URL_BASE}${code}\n`
  const { title, area } = CODES[code]
  return { exitCode: 0, text: page, json: JSON.stringify({ code, title, area, since, url: URL_BASE + code, text: page }, null, 2) }
}
