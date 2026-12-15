// Build-time code highlighting with Shiki. Synchronous (the JavaScript regex engine, grammars imported up front),
// because a page source turns Markdown into .tscl synchronously. Nothing here reaches the browser.
import { createRequire } from 'node:module'
import { createHighlighterCoreSync, type HighlighterCore, type LanguageRegistration, type ShikiTransformer } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguagesInfo } from 'shiki/langs'
import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
} from '@shikijs/transformers'
import angularHtml from 'shiki/langs/angular-html.mjs'
import bash from 'shiki/langs/bash.mjs'
import css from 'shiki/langs/css.mjs'
import diff from 'shiki/langs/diff.mjs'
import html from 'shiki/langs/html.mjs'
import javascript from 'shiki/langs/javascript.mjs'
import json from 'shiki/langs/json.mjs'
import markdown from 'shiki/langs/markdown.mjs'
import toml from 'shiki/langs/toml.mjs'
import tsx from 'shiki/langs/tsx.mjs'
import typescript from 'shiki/langs/typescript.mjs'
import yaml from 'shiki/langs/yaml.mjs'
import zig from 'shiki/langs/zig.mjs'
// The *-default GitHub themes: their token colours meet WCAG AA contrast (the classic github-light/dark don't).
import githubDark from 'shiki/themes/github-dark-default.mjs'
import githubLight from 'shiki/themes/github-light-default.mjs'

// .tscl templates read like Angular's: {{ }}, [prop], (event) and @if/@for, so they borrow its grammar.
const ALIASES: Record<string, string> = { tscl: 'angular-html', ts: 'typescript', js: 'javascript', sh: 'bash', shell: 'bash', zsh: 'bash', md: 'markdown', yml: 'yaml',
  // File extensions Shiki has no alias for (<<< snippets take the language from the extension): C and C++ headers and sources
  h: 'c', hh: 'cpp', hpp: 'cpp', hxx: 'cpp', cc: 'cpp', cxx: 'cpp' }

// One change for WCAG AA: the light theme's comments (#6e7781, 4.55:1 on white, less on any tinted line) use GitHub's
// newer muted grey (#59636e, 5.9:1). Every other token in both themes already passes on its theme's background.
const light = JSON.parse(JSON.stringify(githubLight).replace(/#6e7781/gi, '#59636e'))

let highlighter: HighlighterCore | undefined
const get = () => (highlighter ??= createHighlighterCoreSync({
  themes: [light, githubDark],
  langs: [angularHtml, bash, css, diff, html, javascript, json, markdown, toml, tsx, typescript, yaml, zig],
  engine: createJavaScriptRegexEngine(),
}))

// Each distinct block once: a big site includes the same code many times (lesson steps copying unchanged files: 57%
// of one site's highlighting). Keyed by the language a block resolves to, so one added later isn't served as text; cleared
// when a grammar is registered (addLanguages).
// ponytail: unbounded, for the life of the process (a site's distinct code); add an LRU if memory ever shows up.
const done = new Map<string, string>()

const load = createRequire(import.meta.url)
/** Shiki's grammar for a language name, from this package's own Shiki (the site installs nothing). */
function grammar(name: string): LanguageRegistration[] {
  const fail = () => { throw new Error(`@clarusjs/content: Shiki has no grammar "${name}"`) }
  if (!/^[a-z0-9][a-z0-9+#.-]*$/i.test(name) || name.includes('..')) fail() // a name, never a path
  try {
    // require(): synchronous, as highlighting is (Node 22.12+ loads ES modules this way)
    return (load(`shiki/langs/${name}.mjs`) as { default: LanguageRegistration[] }).default
  } catch {
    return fail()
  }
}

/**
 * More languages: names of Shiki's grammars (`'rust'`, `'go'`), loaded from this package's own Shiki, or grammars
 * of your own. A language already loaded is left as is.
 */
export function addLanguages(langs: (string | LanguageRegistration | LanguageRegistration[])[]): void {
  const hl = get()
  const loaded = new Set(hl.getLoadedLanguages())
  const add = langs.flatMap((l) => (typeof l === 'string' ? (loaded.has(l) ? [] : grammar(l)) : l)).filter((l) => !loaded.has(l.name))
  if (add.length) {
    hl.loadLanguageSync(add)
    // A new grammar can inject into one already used (Shiki reloads it): what was highlighted before may change.
    // ponytail: clears everything on any new grammar; languages load on first use, early in a build, so little is lost.
    done.clear()
  }
}

// Every language Shiki ships, by its id and its aliases ('rb' → ruby): a page using one loads it, once.
const SHIKI = new Map(bundledLanguagesInfo.flatMap((l) => [l.id, ...(l.aliases ?? [])].map((name) => [name, l.id] as const)))
const unavailable = new Set<string>()
/** The loaded language for `id`: already loaded, or Shiki's, loaded now; undefined for one Shiki doesn't have. */
function language(hl: HighlighterCore, id: string): string | undefined {
  if (hl.getLoadedLanguages().includes(id)) return id
  const shiki = SHIKI.get(id.toLowerCase())
  if (!shiki || unavailable.has(shiki)) return undefined
  try {
    addLanguages([shiki])
    return shiki
  } catch {
    unavailable.add(shiki) // ponytail: a grammar that fails to load is plain text for the rest of the build, silently
    return undefined
  }
}

// Text in the block's own colour needs no span: the <pre> sets the same --shiki-light/--shiki-dark, and the theme's
// `.shiki span { color: var(--shiki-light) }` reads them through .line, by inheritance. A site of lessons with their
// projects' code was 90% highlight markup, a third of it these spans.
const own = `--shiki-light:${light.fg ?? light.colors['editor.foreground']};--shiki-dark:${githubDark.fg ?? githubDark.colors!['editor.foreground']}`.toLowerCase()
const plainText: ShikiTransformer = {
  name: 'clarusjs:plain-text',
  line(line) {
    line.children = line.children.flatMap((c) => (c.type === 'element' && c.tagName === 'span' && String(c.properties.style ?? '').toLowerCase() === own ? c.children : [c]))
  },
}

const transformers: ShikiTransformer[] = [
  transformerNotationDiff(),
  transformerNotationFocus(),
  transformerNotationHighlight(),
  transformerNotationErrorLevel(),
  transformerMetaHighlight(),
  plainText, // last: the notation transformers read the tokens as Shiki made them
]


/** Highlighted <pre> for `code` in `lang` (any language Shiki has, loaded on first use; others are plain text); `meta` carries `{1,3-5}`. */
export function highlight(code: string, lang: string, meta: string): string {
  const hl = get()
  const resolved = language(hl, Object.hasOwn(ALIASES, lang) ? ALIASES[lang]! : lang) ?? 'text' // own keys only: ```constructor is no alias
  const key = `${resolved}\0${meta}\0${code}`
  let html = done.get(key)
  if (html === undefined) {
    html = hl.codeToHtml(code, {
      lang: resolved,
      themes: { light: 'github-light-default', dark: 'github-dark-default' },
      defaultColor: false, // colours only as --shiki-light/--shiki-dark: the page's theme picks one with CSS
      meta: { __raw: meta },
      mergeSameStyleTokens: true, // neighbouring tokens of one colour in one span
      tokenizeTimeLimit: 0, // no per-line time limit: on a slow or loaded machine Shiki's 500 ms default leaves the rest of a line uncoloured
      transformers,
    })
    done.set(key, html)
  }
  return html
}
