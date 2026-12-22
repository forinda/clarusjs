// #807: in @scope, `.card` reads as `:scope .card` and misses the root. Each selector without :scope or & gets
// :where(:scope, :scope *) in its first compound (no added specificity). @keyframes, unscoped by @scope, are renamed.

const ROOT = ':where(:scope, :scope *)'
// At-rules whose block holds style rules, rewritten like the top level
const GROUPS = /^(?:media|supports|container|layer|starting-style)$/i
const KEYFRAMES = /^(?:-\w+-)?keyframes$/i
// Pseudo-elements still written with one colon
const LEGACY = /^:(?:before|after|first-line|first-letter)(?![\w-])/i

// A `<style scoped>` block's CSS, rewritten for `@scope` (see above). `id`: the component's scope id. `names`: the
// keyframes the component's scoped blocks define (each adds its own), so a block uses another's. `warn`: called for a
// selector that starts outside the component (#826·3), with its offset and what it starts with (html, body, :root,
// :global).
export function scopeCss(css: string, id: string, names: Set<string> = new Set(), vars: Set<string> = new Set(), warn?: (text: string, at: number, context: string) => void): string {
  const b = blankCss(css)
  const edits: { at: number; text: string }[] = []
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
  // The compound from start: where to add to it (its end, or a pseudo-element's start) and where it ends
  const compound = (start: number, to: number) => {
    let stop = next(start, ' \t\n\r\f>+~')
    if (stop === -1 || stop > to) stop = to
    for (let k = start, d = 0; k < stop; k++) {
      const c = b[k]
      if (c === '(' || c === '[') d++
      else if (c === ')' || c === ']') d--
      else if (d === 0 && c === ':' && (b[k + 1] === ':' || LEGACY.test(b.slice(k, stop)))) return [k, stop] as const
    }
    return [stop, stop] as const
  }
  // #826·3: html, body or :root as the first compound is outside the component: `html.dark:where(:scope, :scope *) .t`
  // matches nothing. `.t:is(html.dark *)` does (Chromium, root and inside). :global() anywhere: the browser drops it.
  const outside = (start: number, stop: number, to: number) => {
    const sel = css.slice(start, to).trim()
    const first = css.slice(start, stop)
    const global = /^:global\((.*)\)$/is.exec(first)
    const context = global ? ':global' : /^(?:html|body|:root)(?![\w-])/i.exec(first)?.[0].toLowerCase()
    if (!context && !/:global\(/i.test(sel)) return
    // The rest after the first compound and its combinator, and the form that works: the context moved into :is()
    const comb = /^\s*([>+~]?)\s*/.exec(css.slice(stop, to))!
    const rest = stop + comb[0].length
    let fix: string | undefined
    if (context && rest < to && stop > start) {
      const [at] = compound(rest, to)
      fix = `${css.slice(rest, at)}:is(${global ? global[1] : first} ${comb[1] ? `${comb[1]} ` : ''}*)${css.slice(at, to)}`.trim()
    }
    const instead = fix ? `Write ${fix}` : 'Put the rule in a <style global> block'
    if (global || !context) warn!(`:global() isn't supported: <style scoped> is scoped with @scope, and the browser drops a rule it can't read ("${sel}"). ${instead}${fix ? ' to style the component\'s element inside that context, or put the rule in a <style global> block' : ''}`, start, ':global')
    else if (!fix) warn!(`"${sel}" in <style scoped> matches nothing: scoped rules match the component's elements, and ${context} is outside the component. Write :scope for the component's root element, or put the rule in a <style global> block`, start, context)
    else warn!(`"${sel}" in <style scoped> matches nothing: scoped rules start inside the component, and ${first} is outside the component. ${instead} to style the component's element inside that context`, start, context)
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
        const [end, stop] = compound(start, comma)
        edits.push({ at: end, text: ROOT })
        if (warn) outside(start, stop, comma)
      } else if (warn && lead !== -1 && /:global\(/i.test(sel)) outside(s + lead, s + lead, comma)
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
        const name = /^[^\s{]+/.exec(b.slice(i + at[0].length, stop))?.[0]
        if (name) { names.add(name); edits.push({ at: i + at[0].length + name.length, text: `-${id}` }) }
      }
      i = after
    }
  }
  list(0, b.length)
  // The names in a declaration's value, read from the CSS as written (strings are blanked in b): a quoted name
  // ("spin") is the same name
  const rename = (m: RegExpMatchArray, value: string) => {
    const from = m.index! + m[0].length - value.length
    for (const w of css.slice(from, from + value.length).matchAll(/(["']?)([^\s,()"']+)\1/g)) {
      if (names.has(w[2]!)) edits.push({ at: from + w.index! + w[1]!.length + w[2]!.length, text: `-${id}` })
    }
  }
  // The custom properties an animation reads (var(--motion)), in any scoped block (vars, like names, collects across
  // them, even before any keyframes are known): their values name keyframes too. ponytail: one step, not a property
  // that reads another
  for (const m of b.matchAll(/(?<![\w.#-])(?:-\w+-)?animation(?:-name)?\s*:([^;{}]*)/g)) {
    rename(m, m[1]!)
    for (const v of m[1]!.matchAll(/var\(\s*(--[\w-]+)/g)) vars.add(v[1]!)
  }
  for (const m of b.matchAll(/(?<![\w-])(--[\w-]+)\s*:([^;{}]*)/g)) if (vars.has(m[1]!)) rename(m, m[2]!)
  let out = css
  for (const e of edits.sort((x, y) => y.at - x.at)) out = out.slice(0, e.at) + e.text + out.slice(e.at)
  return out
}

/**
 * Comments, strings, unquoted url()s and escapes blanked, same length: offsets stay, and what's inside them doesn't
 * count. A { in a url() isn't a block; an escaped ) doesn't end one; its name may be written with escapes (u\72l).
 * A hex escape ends at one whitespace, CRLF counting as one (CSS reads it as a newline).
 * Escapes become `_`, the rest spaces. An unterminated comment or string stays as written.
 */
export function blankCss(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(?<![\w\\-])(?:u|\\0{0,4}[57]5(?:\r\n|\s)?|\\u)(?:r|\\0{0,4}[57]2(?:\r\n|\s)?|\\r)(?:l|\\0{0,4}[46]c(?:\r\n|\s)?|\\l)\(\s*(?:[^\s"')\\]|\\[\s\S])(?:[^)\\]|\\[\s\S])*\)|\\(?:[\da-fA-F]{1,6}(?:\r\n|\s)?|[\s\S])/gi, (m) => (m[0] === '\\' ? '_'.repeat(m.length) : ' '.repeat(m.length)))
}
