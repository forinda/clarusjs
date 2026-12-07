// #807: <style scoped> compiles to native @scope, where a selector without :scope or & is read as a descendant of the
// root (`.card` = `:scope .card`), so it never matched the component's top-level element. Each such selector gets
// :where(:scope, :scope *) in its first compound: the root or anything inside it, at no extra specificity.
// @scope doesn't scope names, so @keyframes are renamed for the component, with the animations that use them.
// A string scanner, not a CSS parser: it only needs rule boundaries and selector compounds.

const ROOT = ':where(:scope, :scope *)'
// At-rules whose block holds style rules, rewritten like the top level
const GROUPS = /^(?:media|supports|container|layer|starting-style)$/
const KEYFRAMES = /^(?:-\w+-)?keyframes$/
// Pseudo-elements still written with one colon
const LEGACY = /^:(?:before|after|first-line|first-letter)(?![\w-])/

/** A `<style scoped>` block's CSS, rewritten for `@scope` (see above). `id`: the component's scope id. @internal */
export function scopeCss(css: string, id: string): string {
  // Comments and quoted text blanked, same length: offsets stay, and the `{ , & :scope` inside them don't count
  // An escape (`.md\:flex`, `.a\ b`, `.\31 a` with the space that ends it) is part of a name: blanked to name characters
  const b = css.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\\(?:[\da-fA-F]{1,6}\s?|[\s\S])/g, (m) => (m[0] === '\\' ? '_'.repeat(m.length) : ' '.repeat(m.length)))
  const edits: { at: number; text: string }[] = []
  const names = new Set<string>()
  // The first of `chars` from i, outside () and [], or -1
  const next = (i: number, chars: string) => {
    for (let d = 0; i < b.length; i++) {
      const c = b[i]!
      if (c === '(' || c === '[') d++
      else if (c === ')' || c === ']') d--
      else if (d <= 0 && chars.includes(c)) return i
    }
    return -1
  }
  // Just after the } that closes the { at i
  const close = (i: number) => {
    for (let d = 0; i < b.length; i++) if (b[i] === '{') d++; else if (b[i] === '}' && --d === 0) return i + 1
    return b.length
  }
  const selectors = (from: number, to: number) => {
    for (let s = from; s < to;) {
      let comma = next(s, ',')
      if (comma === -1 || comma > to) comma = to
      const sel = b.slice(s, comma)
      const lead = sel.search(/\S/)
      // Left as written: one with :scope or & (already says where it starts), or relative (`> p`: a child of the root)
      if (lead !== -1 && !/:scope(?![\w-])|&/.test(sel) && !'>+~'.includes(sel[lead]!)) {
        const start = s + lead
        // The first compound ends at whitespace or a combinator, or earlier at a pseudo-element
        let end = next(start, ' \t\n\r>+~')
        if (end === -1 || end > comma) end = comma
        for (let k = start, d = 0; k < end; k++) {
          const c = b[k]
          if (c === '(' || c === '[') d++
          else if (c === ')' || c === ']') d--
          else if (d === 0 && c === ':' && (b[k + 1] === ':' || LEGACY.test(b.slice(k, end)))) { end = k; break }
        }
        edits.push({ at: end, text: ROOT })
      }
      s = comma + 1
    }
  }
  // A list of rules from i to end: style rules, at-rules, and declarations (which @scope applies to :scope)
  const list = (i: number, end: number) => {
    while (i < end) {
      const lead = b.slice(i, end).search(/\S/)
      if (lead === -1) return
      i += lead
      const stop = next(i, '{;}')
      if (stop === -1 || stop >= end || b[stop] === '}') return
      if (b[stop] === ';') { i = stop + 1; continue }
      const after = close(stop)
      const at = /^@([\w-]+)\s*/.exec(b.slice(i, stop))
      if (!at) selectors(i, stop)
      else if (GROUPS.test(at[1]!)) list(stop + 1, after - 1)
      else if (KEYFRAMES.test(at[1]!)) {
        // ponytail: an identifier name only; a quoted one (@keyframes "spin") stays global
        const name = /^[\w-]+/.exec(b.slice(i + at[0].length, stop))?.[0]
        if (name) { names.add(name); edits.push({ at: i + at[0].length + name.length, text: `-${id}` }) }
      }
      i = after
    }
  }
  list(0, b.length)
  // ponytail: names are renamed where this block defines them; keyframes in another scoped block of the same
  // component aren't seen. Collect them per component if that is ever wanted.
  if (names.size) {
    for (const m of b.matchAll(/(?<![\w.#-])(?:-\w+-)?animation(?:-name)?\s*:([^;{}]*)/g)) {
      const from = m.index! + m[0].length - m[1]!.length
      for (const w of m[1]!.matchAll(/[\w-]+/g)) if (names.has(w[0])) edits.push({ at: from + w.index! + w[0].length, text: `-${id}` })
    }
  }
  let out = css
  for (const e of edits.sort((x, y) => y.at - x.at)) out = out.slice(0, e.at) + e.text + out.slice(e.at)
  return out
}
