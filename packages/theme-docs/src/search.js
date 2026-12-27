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

/** @param {string} text @returns {string[]} lowercase words of two or more letters, accents folded */
export function tokens(text) {
  return (text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1)
}

// Common English words, not indexed (#914·13): every page has them, so they'd only make the index bigger.
const STOP = new Set('the and for are but not you your all can has have was with this that from its it of to in on is an as at be by or if do so we our than then there these they them into will would which when what'.split(' '))

/** @param {string} word the word with a plural folded to its singular (islands → island, stories → story), as indexed */
export const stem = (word) => word.length > 4 && word.endsWith('ies') ? word.slice(0, -3) + 'y' : word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word

/** @param {string} text @returns {string[]} the words a text is indexed under: tokens, less stop words, as written */
export const terms = (text) => tokens(text).filter((w) => !STOP.has(w))

/** @param {string} word */
export const termFile = (word) => `t-${word.slice(0, 2)}.json`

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
