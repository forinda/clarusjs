// Search, shared by the build (which writes the index) and the browser (which queries it). Plain JavaScript: the
// build side runs from vite.config. Types are the JSDoc here; search.d.ts is generated from it (pnpm types; typecheck and prepack run it).
//
// The index is many small JSON files, never one big one: `t-<xx>.json` maps the words starting with xx to
// [section, weight, section, weight…]; `s-<n>.json` holds sections n*64 to n*64+63 ({ u: url, p: page, h: heading,
// t: text }). A query loads one term file per word and the section files of its best results.

/**
 * A search result: a page section (url with #heading, page title, heading, text).
 * @typedef {{ u: string; p: string; h: string; t: string }} Section
 */

/** Sections per `s-<n>.json` file. */
export const CHUNK = 64

/** The site's base path ('/' unless Vite's `base` is set), where the search index is fetched from. */
/** @type {string} */
// Written out as import.meta.env.BASE_URL, which Vite replaces: Vite's dev module runner refuses any other way of
// reading import.meta.env (a cast in parentheses included). Outside Vite there is no env: '/'.
// @ts-ignore import.meta.env is Vite's
export const base = import.meta.env?.BASE_URL ?? '/'

// Latin letters that don't decompose under NFKD (#2030), spelled as their base letters, as é folds to e
/** @type {Record<string, string>} */
const LETTERS = { ł: 'l', ø: 'o', æ: 'ae', ß: 'ss', đ: 'd', œ: 'oe', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŧ: 't' }

/** @param {string} text lowercase, accents folded */
const fold = (text) => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[łøæßđœðþıħŧ]/g, (c) => LETTERS[c] ?? c)

// A word (#2030): letters and digits of any script, with the marks inside it (Devanagari's vowel signs); Chinese and
// Japanese characters apart from the rest (使用resource读取 is three words).
// ponytail: scripts written without spaces (Chinese, Japanese, Thai) give one word per run, found by its start;
// Intl.Segmenter would split them, at its cost in the browser.
// By Script_Extensions (#2030 review): the voiced marks NFKD splits off kana (ペ → ヘ + ゜) and ー belong to the word;
// a letter, mark or digit only, so the punctuation those scripts share (、。) still ends it.
const CJK_CHAR = '(?=[\\p{L}\\p{M}\\p{N}])[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}]'
const CJK = '\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}'
const WORD = new RegExp(`(?:${CJK_CHAR})+|(?![${CJK}])[\\p{L}\\p{N}](?:(?![${CJK}])[\\p{L}\\p{N}\\p{M}])*`, 'gu')
const CJK_START = new RegExp(`^${CJK_CHAR}`, 'u')
/** @param {string} c a character with its marks, folded @returns {string} its kind of word: c (CJK), w (other), '' (none) */
const kind = (c) => CJK_START.test(c) ? 'c' : /^[\p{L}\p{N}]/u.test(c) ? 'w' : ''

/** @param {string} text @returns {string[]} lowercase words of two or more letters, accents folded */
export function tokens(text) {
  return (fold(text).match(WORD) ?? []).filter((w) => w.length > 1)
}

// Common English words, not indexed (#914·13): every page has them, so they'd only make the index bigger.
const STOP = new Set('the and for are but not you your all can has have was with this that from its it of to in on is an as at be by or if do so we our than then there these they them into will would which when what'.split(' '))

/**
 * @param {string} word the word with a plural folded to its singular (islands → island, stories → story; classes →
 * class, boxes → box, matches → match, wishes → wish: -es after s, x, z, ch and sh, #2031), as indexed
 */
export const stem = (word) => word.length > 4 && word.endsWith('ies') ? word.slice(0, -3) + 'y'
  : word.length > 4 && /(?:[sxz]|[cs]h)es$/.test(word) ? word.slice(0, -2)
  : word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word

/** @param {string} text @returns {string[]} the words a text is indexed under: tokens, less stop words, as written */
export const terms = (text) => tokens(text).filter((w) => !STOP.has(w))

/**
 * The term file a word is in: its first two letters, or outside a-z and 0-9 their code points in hex (#2030), so
 * every name is ASCII and safe in a URL and on any file system (t-43f-440.json).
 * @param {string} word
 */
export const termFile = (word) => {
  const head = [...word].slice(0, 2)
  return `t-${head.every((c) => /^[a-z0-9]$/.test(c)) ? head.join('') : head.map((c) => /** @type {number} */ (c.codePointAt(0)).toString(16)).join('-')}.json`
}

/**
 * Sections matching every word of the query (the last one as a prefix, so results come while typing), best first:
 * a word in a heading counts 10, in the page's title 5, each use in the text 1 (at most 3). Stop words are skipped, plurals
 * match their singular.
 * @param {string} query
 * @param {(file: string) => Promise<any>} load a file of the index, parsed
 * @param {number} [limit]
 * @returns {Promise<Section[]>}
 */
export async function search(query, load, limit = 10) {
  // As indexed; the last word as typed if it's a stop word, the start of another ("the" → theme)
  const typed = tokens(query), end = typed.at(-1)
  const words = [...terms(typed.slice(0, -1).join(' ')), ...(end ? [end] : [])]
  if (!words.length) return []
  const shards = await Promise.all(words.map((w) => load(termFile(w)).catch(() => ({}))))
  /** @type {Map<number, number> | undefined} */
  let scores
  for (const [i, word] of words.entries()) {
    const last = i === words.length - 1
    /** @type {Map<number, number>} */
    const found = new Map()
    for (const [term, postings] of Object.entries(/** @type {Record<string, number[]>} */ (shards[i]))) {
      // Words are indexed as written (#1872 review): a plural meets its singular by their stems, and the last word
      // also starts what it may be the start of (storie → stories); a word with an s more is its plural (cookie → cookies)
      if (term !== word && stem(term) !== stem(word) && term !== word + 's' && word !== term + 's' && !(last && term.startsWith(word))) continue
      for (let j = 0; j < postings.length; j += 2) found.set(postings[j], (found.get(postings[j]) ?? 0) + postings[j + 1])
    }
    scores = scores ? new Map([...scores].filter(([id]) => found.has(id)).map(([id, s]) => [id, s + /** @type {number} */ (found.get(id))])) : found
  }
  const best = [...(scores ?? [])].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id)
  /** @type {Map<number, Section[]>} */
  const chunks = new Map()
  await Promise.all([...new Set(best.map((id) => Math.floor(id / CHUNK)))].map(async (n) => chunks.set(n, await load(`s-${n}.json`))))
  return best.map((id) => /** @type {Section[]} */ (chunks.get(Math.floor(id / CHUNK)))[id % CHUNK])
}

/**
 * A text split into the words a query matches and the rest (#1984), for highlighting: a word is marked when it starts
 * with a word of the query, or is its plural or singular, accents folded, as the search matches.
 * @param {string} text
 * @param {string} query
 * @returns {{ t: string; m: boolean }[]}
 */
export function marks(text, query) {
  const words = tokens(query)
  /** @type {{ t: string; m: boolean }[]} */
  const out = []
  const push = (/** @type {string} */ t, /** @type {boolean} */ m) => {
    if (!t) return
    const last = out.at(-1)
    if (last && last.m === m) last.t += t
    else out.push({ t, m })
  }
  // Words where tokens() finds them: runs of characters (each with its combining marks) that fold to letters or digits
  let at = 0
  let from = 0
  let word = ''
  const end = () => {
    if (!word) return
    const w = fold(word)
    push(text.slice(at, from), false)
    push(word, words.some((q) => w.startsWith(q) || stem(w) === stem(q) || w === q + 's' || q === w + 's'))
    at = from + word.length
    word = ''
  }
  let was = ''
  for (const c of text.matchAll(/\P{M}\p{M}*/gu)) {
    const k = kind(fold(c[0]))
    if (k !== was) end()
    was = k
    if (!k) continue
    if (word) word += c[0]
    else { from = c.index; word = c[0] }
  }
  end()
  push(text.slice(at), false)
  return out
}

/**
 * At most `max` characters of a text (#1984): from shortly before its first match, at a word, with … where cut.
 * @param {string} text
 * @param {string} query
 * @param {number} [max]
 */
export function excerpt(text, query, max = 160) {
  if (text.length <= max) return text
  const parts = marks(text, query)
  const first = parts.findIndex((s) => s.m)
  const offset = first < 0 ? 0 : parts.slice(0, first).reduce((n, s) => n + s.t.length, 0)
  const matched = first < 0 ? 0 : /** @type {{ t: string }} */ (parts[first]).t.length
  let start = Math.max(0, offset - 30)
  // At a word: the next space, if it comes before the match (a later one would cut the match off)
  if (start > 0) { const space = text.indexOf(' ', start); if (space !== -1 && space < offset) start = space + 1 }
  let end = Math.min(text.length, start + max - 2)
  // At a word: the space before the cut, unless that would cut the match off (a long word: cut inside it instead)
  if (end < text.length) { const space = text.lastIndexOf(' ', end); if (space > start && space >= Math.min(offset + matched, end)) end = space }
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}

/**
 * Results grouped by their page (#1984), in ranking order: a page where its best section ranks, each item numbered
 * in the order shown (the listbox's option ids and the arrow keys go by it; flatten the groups for that order).
 * A group is a page's URL (`key`; two pages may share a title), shown by its title (`page`).
 * @param {Section[]} results
 * @returns {{ key: string; page: string; items: { r: Section; i: number }[] }[]}
 */
export function grouped(results) {
  /** @type {Map<string, { key: string; page: string; items: { r: Section; i: number }[] }>} */
  const pages = new Map()
  for (const r of results) {
    const key = r.u.split('#')[0] ?? r.u
    ;(pages.get(key) ?? pages.set(key, { key, page: r.p, items: [] }).get(key))?.items.push({ r, i: 0 })
  }
  let i = 0
  for (const g of pages.values()) for (const item of g.items) item.i = i++
  return [...pages.values()]
}
