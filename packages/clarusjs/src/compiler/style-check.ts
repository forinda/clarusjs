// A component <style> block's attributes and CSS, checked before it's scoped or concatenated (#826, #824, #827): a
// preprocessor language or unbalanced CSS is an error (the @scope wrapper's } would close an unclosed {, and another
// component's CSS would follow it in the bundle); an attribute clarusjs doesn't read is a warning.
import type { Code } from './codes.ts'
import type { Attr } from './parse.ts'
import { blankCss } from './scoped-css.ts'

export type StyleProblem = { text: string; at: number; /** its code (#2076) */ code: Code }

const LANGS = new Set(['css', 'postcss'])
const KNOWN = ['scoped', 'global', 'lang']
/** The statements at the top of a scoped block that go before its @scope (compile() hoists the same ones). */
export const STYLE_HEAD = /^(?:\s*@(?:reference|import)\b[^;{]*;)+/

/** The block's attributes: an error (a lang clarusjs can't compile) and warnings (what it ignores), at file offsets. */
export function styleAttrs(attrs: Attr[]): { error?: StyleProblem; warnings: StyleProblem[] } {
  const warnings: StyleProblem[] = []
  for (const a of attrs) {
    const value = a.kind === 'static' ? a.value : undefined
    if (a.name === 'lang' && typeof value === 'string' && !LANGS.has(value.toLowerCase())) {
      return { error: { text: `<style lang="${value}">: clarusjs compiles plain CSS, with no preprocessor. Write CSS (CSS nesting covers most of what Sass and Less do), or compile the file to .css and @import it in the template`, at: a.start, code: 'CL0075' }, warnings }
    }
    if (a.kind === 'static' && (a.name === 'scoped' || a.name === 'global')) {
      if (value !== true) warnings.push({ text: a.name === 'scoped' ? `scoped takes no value: <style scoped="${value}"> is still scoped. Write <style scoped>, or <style> for a global stylesheet` : `global takes no value: write <style global>`, at: a.start, code: 'CL0075' })
      continue
    }
    if (a.kind === 'static' && a.name === 'type' && value === 'text/css') continue
    if (a.kind === 'static' && a.name === 'lang') continue // lang="css" or "postcss"
    if (a.name === 'module') {
      warnings.push({ text: '<style module>: clarusjs doesn\'t compile CSS modules, so this block is a plain, global stylesheet. Use <style scoped> to scope its rules to the component', at: a.start, code: 'CL0075' })
      continue
    }
    const near = KNOWN.find((k) => distance(a.name, k) <= 2)
    warnings.push({ text: `<style> ignores ${a.name}: it takes scoped, global or lang="css"${near ? ` (did you mean ${near}?)` : ''}`, at: a.start, code: 'CL0075' })
  }
  const scoped = attrs.find((a) => a.name === 'scoped'), global = attrs.find((a) => a.name === 'global')
  if (scoped && global) warnings.push({ text: '<style> takes scoped or global, not both: this block is scoped', at: Math.max(scoped.start, global.start), code: 'CL0075' })
  return { warnings }
}

/**
 * The block's CSS: an unclosed {, a } with nothing to close, an unterminated string or comment, and (scoped) a
 * top-level @import after a rule (it'd land inside @scope, where browsers ignore it). `head`: where the statements
 * hoisted out of @scope end. Offsets are into `css`.
 */
export function styleCss(css: string, scoped: boolean, head: number): StyleProblem | undefined {
  // Closed comments and strings, unquoted url()s and escapes are blanked: a comment or quote mark left is unclosed.
  const b = blankCss(css)
  const open: number[] = []
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!
    if (c === '/' && b[i + 1] === '*') return { text: 'unclosed comment: end it with */', at: i, code: 'CL0076' }
    if (c === '"' || c === "'") return { text: `unterminated string: close it with ${c} on the same line`, at: i, code: 'CL0076' }
    if (c === '{') open.push(i)
    else if (c === '}') {
      if (open.pop() === undefined) return { text: 'unexpected }: no { before it opens a rule. Remove it, or add the { it closes', at: i, code: 'CL0076' }
    } else if (c === '@' && scoped && !open.length && i >= head && /^@import(?![\w-])/.test(b.slice(i, i + 8))) {
      return { text: '@import must come before every rule in a <style scoped> block (comments too): after one it ends up inside the component\'s @scope, where browsers ignore it. Move it to the top of the block', at: i, code: 'CL0077' }
    }
  }
  if (open.length) return { text: 'unclosed {: close the rule with }', at: open[open.length - 1]!, code: 'CL0076' }
  return undefined
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const next = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = next
    }
  }
  return row[b.length]!
}
