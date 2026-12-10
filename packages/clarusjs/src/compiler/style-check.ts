// A component <style> block's attributes (#826, #824, #827): a preprocessor language is an error; an attribute
// clarusjs doesn't read is a warning.
import type { Attr } from './parse.ts'

export type StyleProblem = { text: string; at: number }

const LANGS = new Set(['css', 'postcss'])
const KNOWN = ['scoped', 'global', 'lang']

/** The block's attributes: an error (a lang clarusjs can't compile) and warnings (what it ignores), at file offsets. */
export function styleAttrs(attrs: Attr[]): { error?: StyleProblem; warnings: StyleProblem[] } {
  const warnings: StyleProblem[] = []
  for (const a of attrs) {
    const value = a.kind === 'static' ? a.value : undefined
    if (a.name === 'lang' && typeof value === 'string' && !LANGS.has(value.toLowerCase())) {
      return { error: { text: `<style lang="${value}">: clarusjs compiles plain CSS, with no preprocessor. Write CSS (CSS nesting covers most of what Sass and Less do), or compile the file to .css and @import it in the template`, at: a.start }, warnings }
    }
    if (a.kind === 'static' && (a.name === 'scoped' || a.name === 'global')) {
      if (value !== true) warnings.push({ text: a.name === 'scoped' ? `scoped takes no value: <style scoped="${value}"> is still scoped. Write <style scoped>, or <style> for a global stylesheet` : `global takes no value: write <style global>`, at: a.start })
      continue
    }
    if (a.kind === 'static' && a.name === 'type' && value === 'text/css') continue
    if (a.kind === 'static' && a.name === 'lang') continue // lang="css" or "postcss"
    if (a.name === 'module') {
      warnings.push({ text: '<style module>: clarusjs doesn\'t compile CSS modules, so this block is a plain, global stylesheet. Use <style scoped> to scope its rules to the component', at: a.start })
      continue
    }
    const near = KNOWN.find((k) => distance(a.name, k) <= 2)
    warnings.push({ text: `<style> ignores ${a.name}: it takes scoped, global or lang="css"${near ? ` (did you mean ${near}?)` : ''}`, at: a.start })
  }
  const scoped = attrs.find((a) => a.name === 'scoped'), global = attrs.find((a) => a.name === 'global')
  if (scoped && global) warnings.push({ text: '<style> takes scoped or global, not both: this block is scoped', at: Math.max(scoped.start, global.start) })
  return { warnings }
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
