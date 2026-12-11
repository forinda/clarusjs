// The data-cl-swap region of a page, as fragment navigation swaps it: shared by toFragment (handler.ts) and the
// server's page check (data-check.ts, #849), so both see the same region.

/** Comments and raw-text contents (scripts, styles, textareas, the title) blanked out: tags found in it are real. */
export const maskRaw = (html: string): string => html
  .replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length))
  .replace(/(<(script|style|textarea|title)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (_, open: string, _tag, body: string, close: string) => open + ' '.repeat(body.length) + close)

/** Every start tag in masked HTML, with its attributes parsed properly (a '>' in a quoted value doesn't end it). */
export function* startTags(masked: string): Generator<{ index: number; tag: string; names: string[] }> {
  const tags = /<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g
  for (let m = tags.exec(masked); m; m = tags.exec(masked)) {
    yield { index: m.index, tag: m[1]!.toLowerCase(), names: [...m[2]!.matchAll(/\s+([^\s"'>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/g)].map((a) => a[1]!.toLowerCase()) }
  }
}

/**
 * The [start, end) of the first element with a data-cl-swap attribute in masked HTML, its closing tag included;
 * nested tags of the same name are balanced. Undefined when none is marked or it isn't closed (the body swaps).
 */
export function swapRegion(masked: string): [number, number] | undefined {
  for (const { index, tag, names } of startTags(masked)) {
    if (!names.includes('data-cl-swap')) continue
    const same = new RegExp(`<(/?)${tag}(?=[\\s>/])`, 'gi')
    same.lastIndex = index
    let depth = 0
    for (let m = same.exec(masked); m; m = same.exec(masked)) {
      depth += m[1] ? -1 : 1
      if (depth === 0) return [index, masked.indexOf('>', m.index) + 1]
    }
    return
  }
}
