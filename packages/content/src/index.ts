// Markdown pages for clarusjs. A page source: each .md file under src/pages becomes .tscl text (its HTML inside
// the layout), then compiles like any page. Build-time only: nothing here reaches the browser.
import { existsSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import MarkdownIt from 'markdown-it'
import mark from 'markdown-it-mark'
import deflist from 'markdown-it-deflist'
import footnote from 'markdown-it-footnote'
import { parse as parseYaml } from 'yaml'
import type { LanguageRegistration } from 'shiki/core'
import type { Source } from 'clarusjs/vite'
import type { ClarusPlugin } from 'clarusjs/plugin'
import { addLanguages, highlight } from './highlight.ts'
import { expand } from './snippets.ts'

/** Shell languages: `lineNumbers` leaves their commands unnumbered (a script, with a title or a #! line, is numbered). */
const SHELL = new Set(['sh', 'bash', 'shell', 'zsh', 'console', 'powershell', 'ps1'])

/**
 * `markdown()`'s options: the layout, components for blocks, code copy and quizzes, and frontmatter schemas.
 * @see https://clarusjs.com/reference/content#markdown
 */
export type MarkdownOptions = {
  /**
   * The layout every page renders in, root-relative (`/src/layouts/docs.tscl`), inside the page's folder and config
   * layouts. Frontmatter `layout` overrides it; `layout: false` there renders the page with no layout at all.
   */
  layout?: string | false
  /**
   * Render `::: tip` blocks (and alerts) through your own component: `<tag [type]="'tip'">`, with a custom title in its
   * `title` slot. Without it they are plain HTML: `<div class="custom-block tip">`.
   */
  container?: { tag: string; from: string }
  /** Block titles, and the footnotes' names (footnotes, footnoteBack), to localize them: { tip: 'Astuce', note: 'Remarque', … }. */
  titles?: Partial<Record<string, string>>
  /**
   * Put your copy component in every code block: `<tag attach="interaction" />` (it finds the code itself). With
   * `label: true` it also gets `[label]`: the block's title, else its language, for the button's accessible name
   * ("Copy code: a.ts"); the component must then declare a `label` prop. theme-docs' copy does.
   * @see https://clarusjs.com/reference/content
   */
  copy?: { tag: string; from: string; label?: boolean }
  /**
   * A block marked `:playground` (```tscl :playground) gets an "Open in playground" link: `href#<code>`, the code
   * deflate-raw compressed and base64url encoded, as the clarusjs playground reads its share links. Plain HTML, no
   * script; style it with `.open-playground`.
   * A block marked `:embed` is the playground itself in its place: an `<iframe class="playground-embed">` at
   * `href/embed#<code>`, titled "Playground" (or "Playground: " and the block's `[title]`).
   */
  playground?: { href: string; label?: string }
  /**
   * Render ```mermaid blocks as diagrams: each becomes its source in `<pre class="mermaid">` (not highlighted) with your
   * diagram component after it, `<tag attach="visible" />`, which draws it in the browser. theme-docs ships one:
   * `{ tag: 'diagram', from: '@clarusjs/theme-docs/mermaid.tscl' }` (install `mermaid` beside it). Without this option
   * a ```mermaid block is code, as any other.
   */
  mermaid?: { tag: string; from: string }
  /**
   * Synced tabs: `::: code-group sdk` names a group, and groups with the same name switch together (tabs matched by
   * their label). Your component goes in each named group, `<tag />`, and does the syncing in the browser; theme-docs
   * ships one: `{ tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' }`. Every unnamed group gets it too, as
   * `<tag attach="visible" />` (no `data-sync` on its group): theme-docs' makes a group whose tabs scroll take the mouse
   * wheel. Without JavaScript, or without this option, each group works on its own.
   */
  codeGroups?: { tag: string; from: string }
  /**
   * Render `::: quiz` blocks through your quiz component (an island): `<tag [name] [question] [options] [answer]>`,
   * with the explanation as its content. With `slot: true`, a question with inline Markdown (code, emphasis, links)
   * also fills the component's `question` slot with that HTML (`<slot name="question">{{ props.question }}</slot>`;
   * theme-docs' quiz has it); without it the question is plain text. Without this option, quizzes are static HTML
   * that works without JavaScript.
   */
  quiz?: { tag: string; from: string; slot?: boolean }
  /**
   * Number the lines of every code block except shell commands (sh, bash, shell, zsh, console, powershell, ps1): a
   * command is copied, not referred to by line. A shell script is numbered: a block with a file title
   * (```bash [deploy.sh]) or a `#!` first line. `:no-line-numbers` turns one block off, `:line-numbers` one on.
   * @see https://clarusjs.com/docs-sites/code-blocks#code
   */
  lineNumbers?: boolean
  /**
   * Every language Shiki has is highlighted already, loaded the first time a page uses it (by name or alias:
   * ```` ```rust ````, ```` ```py ````), from this package's own Shiki (nothing to install). Add grammars of your own
   * here, or names of Shiki's (`markdown({ langs: ['rust'] })`) to load them up front, where a typo is a build error.
   * A language Shiki doesn't have is plain text.
   * @see https://clarusjs.com/docs-sites/code-blocks#code
   */
  langs?: (string | LanguageRegistration | LanguageRegistration[])[]
  /** `::: quiz` is for lessons (frontmatter `steps: true`); 'everywhere' allows it on any page. */
  quizzes?: 'lessons' | 'everywhere'
  /**
   * Folders of components a page can use by tag without importing them: `'/src/components'` (root-relative), or
   * several, searched in order. `<counter />` imports counter.tscl, `<todoSummary />` todo-summary.tscl. An explicit
   * `@import` wins; an unknown camelCase tag is an error; tags in code stay text.
   */
  components?: string | string[]
  /**
   * Validate each page's frontmatter: one [Standard Schema](https://standardschema.dev) (Zod, Valibot, ArkType…), or
   * one per folder under src/pages (`{ 'guide/**': Guide, 'blog/*.md': Post }`, the first matching glob wins). A
   * page that doesn't match fails the build; the schema's output (defaults, coercions) is what the page gets.
   * Synchronous schemas only.
   * @see https://clarusjs.com/docs-sites/frontmatter
   */
  schema?: StandardSchema | Record<string, StandardSchema>
  /**
   * Makes heading ids (and so their anchors) from the heading's text; default {@link slugify}. A site moving from
   * VitePress passes {@link vitepressSlugify} to keep its anchors. `{#id}` on a heading still wins.
   * @see https://clarusjs.com/reference/content#vitepressslugify
   */
  slugify?: (text: string) => string
  /**
   * markdown-it plugins of your own, run after the built-in ones: a plugin, or `[plugin, ...options]` as
   * `md.use(plugin, ...options)` takes them. For syntax this package doesn't have, such as math:
   * `use: [[texmath, { engine: temml }]]` (markdown-it-texmath and temml, installed in your site) turns `$x^2$` into
   * MathML at build time, which browsers display with no script or stylesheet. What a plugin renders is static HTML,
   * escaped like the rest of the page (`{{` and `@` stay text).
   * @see https://clarusjs.com/docs-sites/markdown-pages#plugins-of-your-own
   */
  use?: (MarkdownItPlugin | [MarkdownItPlugin, ...unknown[]])[]
  /**
   * Puts a page's `<h1>`, when the page starts with it, in the layout's slot of this name (`@slot('title') {…}`), so the
   * layout can place things between the title and the rest in reading order: theme-docs puts "On this page" there on
   * phones. Every layout a Markdown page uses must then render that slot (a layout that wraps another passes it on, with
   * `@slot('title') {<slot name="title"></slot>}`), or the title is lost. Pages without a layout keep their h1 in place.
   * @see https://clarusjs.com/reference/content#markdown
   */
  titleSlot?: string
}

/**
 * A markdown-it plugin: `(md, ...options) => void`, as `md.use()` calls it (`any`: markdown-it's own types aren't a
 * dependency of this package).
 * @see https://clarusjs.com/docs-sites/markdown-pages#plugins-of-your-own
 */
export type MarkdownItPlugin = (md: any, ...options: any[]) => void

/**
 * The Standard Schema interface (https://standardschema.dev), as much of it as validating frontmatter needs.
 * @see https://clarusjs.com/reference/content#markdown
 */
export type StandardSchema<Output = unknown> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    validate(value: unknown): StandardResult<Output> | Promise<StandardResult<Output>>
  }
}
type StandardResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> }> }

/** 'guide/**' and 'blog/*.md' as a regex over a page's path under src/pages: ** any depth, * within one segment. */
function globToRegex(glob: string): RegExp {
  const pattern = glob
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\0A').replace(/\/\*\*$/, '\0B').replace(/\*\*/g, '\0C') // ** first, so * below is one segment
    .replace(/\*/g, '[^/]*')
    .replace(/\0A/g, '(?:.*/)?').replace(/\0B/g, '(?:/.*)?').replace(/\0C/g, '.*')
  return new RegExp(`^${pattern}$`)
}

/**
 * The frontmatter as JSON for the layout's `frontmatter` prop. ponytail: JSON's limits apply (a Date arrives as its ISO
 * string, NaN/Infinity as null); a BigInt becomes its string; what JSON can't hold at all (a cycle) fails, naming the page.
 */
function frontmatterJson(data: Record<string, unknown>, rel: string): string {
  try {
    return JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? String(v) : v))
  } catch (error) {
    throw new Error(`${rel}: frontmatter can't be passed to the layout as JSON: ${(error as Error).message}`)
  }
}

/** The page's frontmatter after its schema (if any): its output, or an error listing each issue. */
/**
 * The frontmatter's YAML as an object (#2051): an error naming the page and the line in it (as `clarusjs check`
 * places it) when it doesn't parse, or when it is a value or a list rather than key: value lines. None is {}.
 */
const safe = <T>(f: () => T): T | undefined => { try { return f() } catch { return undefined } }

function frontmatterOf(yaml: string | undefined, file: string, root: string): Record<string, unknown> {
  const rel = relative(root, file).split(sep).join('/')
  const fail = (line: number, column: number, message: string): never => { throw Object.assign(new Error(`${rel}:${line}:${column} ${message}`), { line, column }) }
  let data: unknown
  try {
    data = yaml ? parseYaml(yaml) : null
  } catch (err) {
    const pos = (err as { linePos?: { line: number; col: number }[] }).linePos?.[0]
    // The YAML's own "at line 2, column 14" counts inside the frontmatter: the page's line is one more, said in front
    let message = String((err as Error).message).split('\n')[0]!.replace(/ at line \d+, column \d+:?$/, '')
    // `description: Voice: something`: a plain value can't hold ": " (YAML reads a new key); say how to write it
    // A plain key only (a quoted one keeps YAML's message); a ` #` comment stays outside the quotes (#2164 review)
    const entry = /^\s*([\w$][\w$.-]*):\s+(.*?\S)(\s+#.*)?\s*$/.exec((yaml ?? '').split(/\r?\n/)[(pos?.line ?? 1) - 1] ?? '')
    if ((err as { code?: string }).code === 'BLOCK_AS_IMPLICIT_KEY' && entry && /:(\s|$)/.test(entry[2]!)) {
      const fix = `${entry[1]}: ${JSON.stringify(entry[2])}${entry[3] ?? ''}`
      if (safe(() => parseYaml(fix))?.[entry[1]!] === entry[2]) message = `${entry[1]}'s value holds a colon that YAML reads as a new key: put the value in quotes, ${fix}`
    }
    // The YAML's line 1 is the page's line 2 (after the opening ---)
    fail((pos?.line ?? 1) + 1, pos?.col ?? 1, `invalid frontmatter: ${message}`)
  }
  if (data === null || data === undefined) return {}
  if (typeof data !== 'object' || Array.isArray(data)) fail(2, 1, `the frontmatter is ${Array.isArray(data) ? 'a list' : `a ${typeof data}`}, not key: value lines (title: My page)`)
  return data as Record<string, unknown>
}

function validateFrontmatter(data: Record<string, unknown>, schema: MarkdownOptions['schema'], file: string, root: string): Record<string, unknown> {
  if (!schema) return data
  const rel = relative(root, file).split(sep).join('/')
  const underPages = rel.replace(/^src\/pages\//, '')
  const pick = '~standard' in schema ? schema : Object.entries(schema as Record<string, StandardSchema>).find(([glob]) => globToRegex(glob).test(underPages))?.[1]
  if (!pick) return data
  const result = (pick as StandardSchema)['~standard'].validate(data)
  if (result instanceof Promise) throw new Error(`${rel}: the frontmatter schema validated asynchronously; markdown({ schema }) needs a synchronous schema`)
  if (result.issues) {
    throw new Error(result.issues.map((issue) => {
      const path = (issue.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.')
      return `${rel}: frontmatter${path ? `.${path}` : ''}: ${issue.message}`
    }).join('\n'))
  }
  return result.value as Record<string, unknown>
}

const TYPES = ['tip', 'info', 'warning', 'danger', 'details', 'code-group', 'quiz', 'steps', 'file-tree'] as const
const TITLES: Record<string, string> = { footnotes: 'Footnotes', footnoteBack: 'Back to reference', tip: 'Tip', info: 'Info', warning: 'Warning', danger: 'Danger', details: 'Details', 'file-tree': 'Files', note: 'Note', important: 'Important', caution: 'Caution' }
// GitHub alerts → container type (the alert's name stays its title).
const ALERTS: Record<string, string> = { note: 'info', tip: 'tip', important: 'info', warning: 'warning', caution: 'danger' }
/** Text safe inside generated .tscl markup: HTML escaped, and nothing a template would read ({ } @). */
const inert = (s: string) => escapeHtml(s).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/@/g, '&#64;')

export { highlightTemplates } from './templates.ts'

/**
 * 'Hello, World!' → 'hello-world'. Shared by heading ids and (later) link checking.
 * @example
 * ```ts run
 * slugify('Getting started!') // => 'getting-started'
 * ```
 * @see https://clarusjs.com/reference/content#slugify
 */
export function slugify(text: string): string {
  // A run of another script's letters (Script_Extensions, so ー and Arabic vowel marks count), with the marks after
  // them, keeps its letters, marks and digits, recomposed (й, Hangul syllables). The rest (Latin, Common, Inherited)
  // slugs as before #914: accents off, ø, ß, µ and symbols dropped.
  return text.toLowerCase().replace(/((?:[^\p{scx=Latin}\p{scx=Zyyy}\p{scx=Zinh}\p{M}]\p{M}*)+)|[^]/gu, (s, other?: string) => (other
    ? s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    : s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\s-]/g, ''))).trim().replace(/[\s_-]+/g, '-') || 'section'
}

/** Before a `<` that starts a tag: an even number of backslashes. `\<` is CommonMark's escaped `<`, text (#1683). */
const UNESCAPED = /(?<=(?:^|[^\\])(?:\\\\)*)/
/**
 * VitePress's heading ids (`@mdit-vue/shared`), for `markdown({ slugify })`: accents off, each run of spaces and
 * punctuation one `-`, an underscore before a leading digit. 'HTTPS and HTTP/2' → 'https-and-http-2'.
 * @example
 * ```ts
 * import markdown, { vitepressSlugify } from '@clarusjs/content'
 * markdown({ slugify: vitepressSlugify })
 * ```
 * @see https://clarusjs.com/reference/content#vitepressslugify
 */
export function vitepressSlugify(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u0000-\u001f]/g, '')
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, '-').replace(/^-+|-+$/g, '').replace(/^(\d)/, '_$1').toLowerCase()
}

/** A JavaScript string literal that is safe inside a double-quoted .tscl attribute. */
// A heading's or a choice's text, for titles, anchors' names and quiz options: text and code, and any leaf token a
// plugin of the site adds (math's TeX), but not raw HTML or an image's alt (#1848 review).
const textOf = (children: readonly { type: string; content: string; nesting: number }[] | null) =>
  (children ?? []).filter((c) => c.nesting === 0 && c.type !== 'html_inline' && c.type !== 'image').map((c) => c.content).join('')

// A JavaScript string: line breaks escaped, \r and U+2028/9 too (#2051: a string can't hold them as written)
const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\u0022').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

type Md = InstanceType<typeof MarkdownIt>
type Tok = { type: string; content: string }
const HEADING_WRAP = '<div class="heading-wrap">'

function renderer(options: MarkdownOptions): Md {
  const md = new MarkdownIt({ html: true, linkify: true })
  const titles = { ...TITLES, ...options.titles }
  md.use(mark).use(deflist).use(footnote) // ==text==, definition lists, footnotes (#914)
  // Footnotes as on GitHub: a reference repeated keeps its number ([1], not [1:1]), and the section and the ↩︎ links
  // back have names a screen reader reads (titles.footnotes, titles.footnoteBack).
  md.renderer.rules.footnote_caption = (tokens, i) => `[${(tokens[i]!.meta as { id: number }).id + 1}]`
  md.renderer.rules.footnote_block_open = () => `<hr class="footnotes-sep">\n<section class="footnotes" aria-label="${escapeHtml(titles.footnotes!)}">\n<ol class="footnotes-list">\n`
  md.renderer.rules.footnote_anchor = (tokens, i, opts, env, self) => {
    const { id, subId } = tokens[i]!.meta as { id: number; subId: number }
    const name = `${titles.footnoteBack} ${id + 1}${subId > 0 ? ` (${subId + 1})` : ''}`
    const ref = self.rules.footnote_anchor_name!(tokens, i, opts, env, self) + (subId > 0 ? `:${subId}` : '')
    return ` <a href="#fnref${ref}" class="footnote-backref" aria-label="${escapeHtml(name)}">\u21a9\uFE0E</a>`
  }

  // ::: type [title] … ::: (a longer fence, such as ::::, nests around a shorter one).
  md.block.ruler.before('fence', 'cl_container', (state, startLine, endLine, silent) => {
    const line = state.src.slice(state.bMarks[startLine]! + state.tShift[startLine]!, state.eMarks[startLine]).trim()
    const m = /^(:{3,})\s*([a-z-]+)(?:\s+(.*))?$/.exec(line)
    if (!m || !(TYPES as readonly string[]).includes(m[2]!)) return false
    if (silent) return true
    // The closing ::: is the first one outside fenced code (an example may show ::: itself).
    let close = startLine + 1
    let fence = ''
    for (; close < endLine; close++) {
      const text = state.src.slice(state.bMarks[close]! + state.tShift[close]!, state.eMarks[close]).trim()
      const marker = /^(`{3,}|~{3,})/.exec(text)?.[1]
      if (fence) { if (marker && marker[0] === fence[0] && marker.length >= fence.length && text === marker) fence = ''; continue }
      if (marker) { fence = marker; continue }
      if (text === m[1]) break
    }
    const open = state.push(m[2] === 'code-group' ? 'cl_group_open' : 'cl_container_open', 'div', 1)
    open.info = m[2]!
    // name: as written (a code group's sync name); title falls back to the type's default
    // A code group's :scroll / :wrap (how its tabs lay out) aren't part of its name.
    // Only those words come out, with the space before them; the rest keeps its spacing as written.
    const text = (m[3] ?? '').trim()
    const flag = m[2] === 'code-group' ? /(?:^|\s+):(scroll|wrap)(?=\s|$)/ : undefined
    const tabs = flag ? flag.exec(text)?.[1] : undefined
    const rest = flag ? text.replace(new RegExp(flag.source, 'g'), '').trim() : text
    open.meta = { title: rest || titles[m[2]!]!, name: rest || undefined, ...(tabs ? { tabs } : {}) }
    const oldMax = state.lineMax
    state.lineMax = close
    state.md.block.tokenize(state, startLine + 1, close)
    state.lineMax = oldMax
    state.push(m[2] === 'code-group' ? 'cl_group_close' : 'cl_container_close', 'div', -1).info = m[2]!
    state.line = Math.min(close + 1, endLine)
    return true
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] }) // like a fence: it can interrupt a paragraph or end a list

  // > [!NOTE] … becomes the same block as ::: info, titled with the alert's name, or with the text on the marker's line
  // (#914·14: > [!TIP] Before you start), as plain text.
  md.core.ruler.after('block', 'cl_alerts', (state) => {
    const t = state.tokens
    for (let i = 0; i < t.length - 2; i++) {
      if (t[i]!.type !== 'blockquote_open' || t[i + 1]!.type !== 'paragraph_open' || t[i + 2]!.type !== 'inline') continue
      const m = /^\[!(note|tip|important|warning|caution)\][ \t]*([^\n]*)(?:\n|$)/i.exec(t[i + 2]!.content)
      if (!m) continue
      const name = m[1]!.toLowerCase()
      const own = m[2]!.trim() && textOf(md.parseInline(m[2]!.trim(), {})[0]?.children ?? null)
      t[i + 2]!.content = t[i + 2]!.content.slice(m[0].length)
      let depth = 0
      for (let j = i; j < t.length; j++) {
        if (t[j]!.type === 'blockquote_open') depth++
        else if (t[j]!.type === 'blockquote_close' && --depth === 0) {
          Object.assign(t[j]!, { type: 'cl_container_close', tag: 'div', info: ALERTS[name] })
          break
        }
      }
      Object.assign(t[i]!, { type: 'cl_container_open', tag: 'div', info: ALERTS[name], meta: { title: own || titles[name]! } })
      // The marker's own paragraph is gone if nothing else was on its line.
      if (!t[i + 2]!.content.trim()) t.splice(i + 1, 3)
    }
  })

  // ::: quiz Question: its task list (- [ ] / - [x]) is the options, the rest the explanation. The list becomes one
  // cl_quiz token (rendered as the options and the start of the answer); the question and options are plain text.
  // Inline Markdown as plain text (`code` and **bold** keep their words).
  const plain = (src: string) => textOf(md.parseInline(src, {})[0]?.children ?? null)
  md.core.ruler.after('cl_alerts', 'cl_quiz', (state) => {
    const t = state.tokens
    const env = state.env as { file: string; quizzes: number; quizAllowed: boolean }
    for (let i = 0; i < t.length; i++) {
      if (t[i]!.type !== 'cl_container_open' || t[i]!.info !== 'quiz') continue
      if (!env.quizAllowed) throw new Error(`${env.file}: ::: quiz is for lessons (frontmatter steps: true); markdown({ quizzes: 'everywhere' }) allows it on any page`)
      // Only a list inside this block counts.
      let close = i + 1
      for (let depth = 1; close < t.length; close++) {
        if (t[close]!.type === 'cl_container_open') depth++
        else if (t[close]!.type === 'cl_container_close' && --depth === 0) break
      }
      const start = t.findIndex((tok, j) => j > i && j < close && tok.type === 'bullet_list_open')
      if (start === -1) throw new Error(`${env.file}: a quiz needs exactly one right answer (- [x]) in its list of options`)
      let end = start
      for (let depth = 0; end < t.length; end++) {
        if (t[end]!.type === 'bullet_list_open') depth++
        else if (t[end]!.type === 'bullet_list_close' && --depth === 0) break
      }
      const options: string[] = []
      let answer = -1
      let right = 0
      for (let j = start; j < end; j++) {
        if (t[j]!.type !== 'inline' || t[j]!.level !== t[start]!.level + 3) continue
        const m = /^\[([ xX])\]\s+/.exec(t[j]!.content)
        if (m && m[1] !== ' ') { answer = options.length; right++ }
        options.push(plain(t[j]!.content.replace(/^\[[ xX]\]\s+/, '')))
      }
      if (right !== 1) throw new Error(`${env.file}: a quiz needs exactly one right answer (- [x]) in its list of options`)
      const question = (t[i]!.meta as { title: string }).title
      t[i]!.meta = { title: plain(question), name: `quiz-${env.quizzes++}`, options, answer, html: inlineHtml(question, env) }
      const token = new state.Token('cl_quiz', '', 0)
      token.meta = t[i]!.meta
      t.splice(start, end - start + 1, token)
    }
  })

  // GFM task lists (#914): a list item starting "[ ] " or "[x] " gets a disabled checkbox, with GitHub's classes on the
  // item and its list. Last, once inline content is parsed and cl_quiz has turned a quiz's list into its options.
  md.core.ruler.push('cl_tasks', (state) => {
    const t = state.tokens
    for (let i = 2; i < t.length; i++) {
      const inline = t[i]!
      if (inline.type !== 'inline' || t[i - 1]!.type !== 'paragraph_open' || t[i - 2]!.type !== 'list_item_open') continue
      const m = /^\[([ xX])\] /.exec(inline.content)
      const first = inline.children?.[0]
      if (!m || first?.type !== 'text' || !first.content.startsWith(m[0])) continue
      first.content = first.content.slice(m[0].length - 1) // keeps the space after the box
      const box = new state.Token('html_inline', '', 0)
      // Labelled by the item's own text (its first paragraph), so a screen reader names the box; a nested list stays out
      box.content = `<label><input type="checkbox" class="task-list-item-checkbox" disabled${m[1] === ' ' ? '' : ' checked'} />`
      const close = new state.Token('html_inline', '', 0)
      close.content = '</label>'
      inline.children!.unshift(box)
      inline.children!.push(close)
      t[i - 2]!.attrJoin('class', 'task-list-item')
      for (let j = i - 3, depth = 0; j >= 0; j--) {
        const type = t[j]!.type
        if (type === 'bullet_list_close' || type === 'ordered_list_close') depth++
        else if (type === 'bullet_list_open' || type === 'ordered_list_open') {
          if (depth-- > 0) continue
          if (!String(t[j]!.attrGet('class') ?? '').split(' ').includes('contains-task-list')) t[j]!.attrJoin('class', 'contains-task-list')
          break
        }
      }
    }
  })

  // env carries the page's placeholder list (see protectTags).
  md.renderer.rules.cl_container_open = (tokens, i, _o, env) => {
    const tags = (env as { tags: string[] }).tags
    const { info: type, meta } = tokens[i]!
    const { title } = meta as { title: string }
    if (type === 'details') return `<details class="custom-block details"><summary>${escapeHtml(title)}</summary>\n`
    // #914·15: plain HTML the theme styles (no JavaScript), never the site's callout component. A file tree is its list,
    // named by its title (Files by default); a folder is an item with a list of its own.
    if (type === 'steps') return '<div class="steps">\n'
    if (type === 'file-tree') return `<div class="file-tree" role="group" aria-label="${escapeHtml(title)}">\n`
    if (type === 'quiz') {
      const q = meta as { name: string; html: string; options: string[]; answer: number }
      if (!options.quiz) return `<div class="quiz" data-quiz="${q.name}">`
      // Binding values are JavaScript, not HTML: quote() makes the text a string literal safe inside "…" (no HTML
      // escaping, which the template's {{ }} would show as &lt;…).
      // The question's inline Markdown (code, emphasis, links) in its own slot, as HTML with no template syntax (#1190)
      const question = q.html.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/@/g, '&#64;')
      // Opt-in (quiz.slot), and only a question with markup: a component throws on a fill for a slot it doesn't have,
      // so one written before #1190 keeps showing every question from [question] (#1346 review)
      const slot = !options.quiz.slot || q.html === md.utils.escapeHtml(title) ? '' : `@slot('question') {${question}}`
      tags.push(`<${options.quiz.tag} [name]="${quote(q.name)}" [question]="${quote(title)}" [options]="[${q.options.map(quote).join(', ')}]" [answer]="${q.answer}">${slot}`)
      return `<!--cl-tag-${tags.length - 1}-->`
    }
    if (options.container) {
      tags.push(`<${options.container.tag} [type]="'${type}'">@slot('title') {${inert(title)}}`)
      return `<!--cl-tag-${tags.length - 1}-->\n`
    }
    return `<div class="custom-block ${type}"><p class="custom-block-title">${escapeHtml(title)}</p>\n`
  }
  // A quiz's options and the start of its answer (static HTML; with a quiz component, nothing: it has them as props).
  md.renderer.rules.cl_quiz = (tokens, i) => {
    if (options.quiz) return ''
    const { name, html, options: choices, answer } = tokens[i]!.meta as { name: string; html: string; options: string[]; answer: number }
    const labels = choices.map((text, n) => `<label><input type="radio" name="${name}" value="${n}"> ${escapeHtml(text)}</label>`).join('')
    return `<p class="quiz-question" id="${name}-q">${html}</p><div class="quiz-options" role="radiogroup" aria-labelledby="${name}-q">${labels}</div>`
      + `<details class="quiz-answer"><summary>Show the answer</summary><p class="quiz-correct">Answer: ${escapeHtml(choices[answer]!)}</p>\n`
  }
  // ::: code-group: radio inputs and labels, each followed by its block. CSS shows the checked one's block, so the
  // tabs work without JavaScript.
  // ::: code-group NAME: data-sync="NAME", and the codeGroups component, which switches groups of a name together.
  // Every other group gets the component too, attached once in view (#1849): one that scrolls (the site's CSS says, so
  // only the browser knows) takes the mouse wheel over its tabs and brings a picked tab to the middle.
  md.renderer.rules.cl_group_open = (tokens, i, _o, env) => {
    const e = env as { groups: number; group?: { id: number; n: number; sync?: string } }
    const { name: sync, tabs } = tokens[i]!.meta as { name?: string; tabs?: string } // name: written, never a default title
    e.group = { id: e.groups++, n: 0, ...(sync ? { sync } : {}) }
    // Its tab count (--tabs), for the theme's one-row layout: the group's own code blocks, up to its close.
    let count = 0
    for (let j = i + 1, depth = 0; j < tokens.length; j++) {
      const t = tokens[j]!
      if (t.type === 'cl_group_open' || t.type === 'cl_container_open') depth++
      else if (t.type === 'cl_container_close') depth--
      else if (t.type === 'cl_group_close') { if (depth === 0) break; depth-- }
      else if (t.type === 'fence' && depth === 0) count++
    }
    return `<div class="code-group${tabs ? ` ${tabs}` : ''}" style="--tabs: ${count}"${sync ? ` data-sync="${inert(sync)}"` : ''}>`
  }
  md.renderer.rules.cl_group_close = (_t, _i, _o, env) => {
    const e = env as { tags: string[]; group?: { sync?: string } }
    let out = ''
    if (e.group && options.codeGroups) {
      e.tags.push(`<${options.codeGroups.tag}${e.group.sync ? '' : ' attach="visible"'} />`)
      out = `<!--cl-tag-${e.tags.length - 1}-->`
    }
    delete e.group
    return out + '</div>\n'
  }

  // A table sits in a wrapper that scrolls it sideways on a small screen, so the table keeps display: table (a frame,
  // width: 100%, #1169). The wrapper takes focus, so keyboard users can scroll it (WCAG 2.1.1).
  md.renderer.rules.table_open = (tokens, i, options, _env, self) => '<div class="table-wrap" tabindex="0">\n' + self.renderToken(tokens, i, options)
  md.renderer.rules.table_close = (tokens, i, options, _env, self) => self.renderToken(tokens, i, options) + '</div>\n'

  // ```lang {1,3} {.class} [title] :line-numbers (or :no-line-numbers, with lineNumbers on)
  md.renderer.rules.fence = (tokens, i, _o, env) => {
    const e = env as { tags: string[]; group?: { id: number; n: number } }
    const info = tokens[i]!.info.trim()
    const lang = /^[^\s{[:]+/.exec(info)?.[0] ?? 'text'
    if (options.mermaid && lang === 'mermaid' && !e.group) {
      e.tags.push(`<${options.mermaid.tag} attach="visible" />`)
      // The island first: attach="visible" fires as the diagram's top comes into view, not once its source has scrolled by
      return `<div class="mermaid-diagram"><!--cl-tag-${e.tags.length - 1}--><pre class="mermaid" tabindex="0">${inert(tokens[i]!.content.replace(/\n$/, ''))}</pre></div>\n`
    }
    // [title], or Expressive Code's title="…" (#914·14), whole: brackets in it are its own (#1872 review)
    // (whichever comes first: [it's "a.ts"] keeps its quotes)
    const [b, q] = [/\[([^\]]+)\]/.exec(info), /(?:^|\s)title="([^"]+)"/.exec(info)]
    const title = (b && (!q || b.index < q.index) ? b : q)?.[1]
    const code = tokens[i]!.content
    // :embed: the playground itself, with the sample, in place of the block (to read, edit and run on the page).
    if (options.playground && !e.group && /(^|\s):embed\b/.test(info)) {
      const src = `${options.playground.href.replace(/\/$/, '')}/embed#${deflateRawSync(code).toString('base64url')}`
      return `<iframe class="playground-embed" src="${escapeHtml(src)}" title="${escapeHtml(title ? `Playground: ${title}` : 'Playground')}" loading="lazy"></iframe>\n`
    }
    // Shell commands aren't numbered; a shell script (a file title, or a #! line) is. In a code group a title is the
    // tab's label: a script's only if it is a file name ([deploy.sh], not [pnpm]).
    const command = SHELL.has(lang.toLowerCase()) && !(title && (!e.group || /\.\w+$/.test(title))) && !code.startsWith('#!')
    const lineNumbers =
      /(^|\s):line-numbers\b/.test(info) ||
      (!!options.lineNumbers && !command && !/(^|\s):no-line-numbers\b/.test(info))
    let out = ''
    if (e.group) {
      const id = `cl-group-${e.group.id}-${e.group.n}`
      out += `<input type="radio" name="cl-group-${e.group.id}" id="${id}"${e.group.n === 0 ? ' checked' : ''}><label for="${id}">${escapeHtml(title ?? lang)}</label>`
      e.group.n++
    }
    // {.error .wide}: classes on the block (#1191), so a site styles kinds of output apart; in braces of their own
    const classes = /\{(\s*\.[\w-]+(?:\s+\.[\w-]+)*\s*)\}/.exec(info)?.[1]!.trim().split(/\s+/).map((c) => ` ${c.slice(1)}`).join('') ?? ''
    out += `<div class="code-block language-${escapeHtml(lang)}${lineNumbers ? ' line-numbers' : ''}${classes}">`
    if (title && !e.group) out += `<p class="code-title">${escapeHtml(title)}</p>`
    out += `<span class="lang">${escapeHtml(lang)}</span>${highlight(code.replace(/\n$/, ''), lang, info.slice(lang.length))}`
    if (lineNumbers) {
      const count = code.replace(/\n$/, '').split('\n').length
      out += `<div class="line-numbers-column" aria-hidden="true">${Array.from({ length: count }, (_, n) => `<span>${n + 1}</span>`).join('')}</div>`
    }
    if (options.playground && /(^|\s):playground\b/.test(info)) {
      const hash = deflateRawSync(code).toString('base64url')
      out += `<a class="open-playground" href="${escapeHtml(options.playground.href)}#${hash}">${escapeHtml(options.playground.label ?? 'Open in playground')}</a>`
    }
    if (options.copy) {
      // With label: its name says which block it copies (#916): the title, else the language.
      e.tags.push(`<${options.copy.tag} attach="interaction"${options.copy.label ? ` [label]="${quote(title ?? lang)}"` : ''} />`)
      out += `<!--cl-tag-${e.tags.length - 1}-->`
    }
    return `${out}</div>${e.group ? '' : '\n'}`
  }

  md.renderer.rules.cl_container_close = (tokens, i, _o, env) => {
    const tags = (env as { tags: string[] }).tags
    if (tokens[i]!.info === 'details') return '</details>\n'
    if (tokens[i]!.info === 'steps' || tokens[i]!.info === 'file-tree') return '</div>\n'
    if (tokens[i]!.info === 'quiz') {
      if (!options.quiz) return '</details></div>\n'
      tags.push(`</${options.quiz.tag}>`)
      return `<!--cl-tag-${tags.length - 1}-->\n`
    }
    if (options.container) {
      tags.push(`</${options.container.tag}>`)
      return `<!--cl-tag-${tags.length - 1}-->\n`
    }
    return '</div>\n'
  }
  // [text](./other.md): relative links to page source files become their routes, so authors link by file.
  md.core.ruler.push('cl_page_links', (state) => pageLinks(state.tokens, state.env))
  /** Inline Markdown as HTML, its page links made routes like the page's own (a quiz question, #1346 review). */
  function inlineHtml(text: string, env: Record<string, unknown>): string {
    const tokens = md.parseInline(text, env)
    pageLinks(tokens, env)
    return md.renderer.render(tokens, md.options, env)
  }
  function pageLinks(tokens: ReturnType<typeof md.parseInline>, env: Record<string, unknown>): void {
    const { file, root } = env as { file?: string; root?: string }
    if (!file || !root) return
    const pages = resolve(root, 'src/pages') + sep
    for (const block of tokens) {
      for (const token of block.children ?? []) {
        if (token.type !== 'link_open') continue
        const m = /^(?![a-z][\w+.-]*:|\/|#)([^?#]+\.(?:md|tscl))([?#].*)?$/i.exec(String(token.attrGet('href') ?? ''))
        if (!m) continue
        const target = resolve(dirname(file), m[1]!)
        if (!target.startsWith(pages)) continue // not a page: left for the link checker
        // As the router serves it (routeFromFile): a (group) folder (#2048) organises pages and leaves the URL; folders only
        const route = `/${relative(pages, target).split(sep).join('/').replace(/(?<=^|\/)\([^/()]+\)\//g, '').replace(/\.(md|tscl)$/i, '').replace(/(^|\/)index$/, '')}`
        token.attrSet('href', (route.length > 1 ? route.replace(/\/$/, '') : route) + (m[2] ?? ''))
      }
    }
  }

  // {since=0.16.0}, {deprecated=0.17.0 removed=0.18.0}: when a feature came and when it goes, as a badge (in a
  // heading, a table cell or text). Not part of a heading's id or anchor text. Anything else in braces stays text.
  const VERSION = /\{((?:since|deprecated|removed)=\d+\.\d+\.\d+(?:\s+(?:since|deprecated|removed)=\d+\.\d+\.\d+)*)\}/g
  md.core.ruler.after('inline', 'cl_versions', (state) => {
    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.children) continue
      block.children = block.children.flatMap((t) => {
        if (t.type !== 'text' || !VERSION.test(t.content)) return [t]
        VERSION.lastIndex = 0
        const out: (typeof t)[] = []
        let at = 0
        for (const m of t.content.matchAll(VERSION)) {
          out.push(Object.assign(new state.Token('text', '', 0), { content: t.content.slice(at, m.index) }))
          const v = Object.fromEntries(m[1]!.split(/\s+/).map((kv) => kv.split('=') as [string, string]))
          const label = v.since ? `Since ${v.since}` : v.deprecated ? `Deprecated in ${v.deprecated}${v.removed ? `, removed in ${v.removed}` : ''}` : `Removed in ${v.removed}`
          const kind = v.since ? 'since' : v.deprecated ? 'deprecated' : 'removed'
          out.push(Object.assign(new state.Token('html_inline', '', 0), { content: `<span class="version" data-version="${kind}">${escapeHtml(label)}</span>` }))
          at = m.index! + m[0].length
        }
        out.push(Object.assign(new state.Token('text', '', 0), { content: t.content.slice(at) }))
        return out.filter((x) => x.type !== 'text' || x.content)
      })
    }
  })

  // A trailing `{#id}` is the heading's id as written, and leaves its text (so the outline and search too). Read
  // from the source before inline parsing, so emphasis can't split it (`{#_a_}`), and never inside code (the
  // source ends in a backtick). Letters, digits, `_`, `.`, `:` and `-` only: they need no escaping in an href,
  // the search index or the link checker.
  md.core.ruler.before('inline', 'cl_heading_ids', (state) => {
    state.tokens.forEach((token, i) => {
      const own = token.type === 'heading_open' ? /\s*\{#([\p{L}\p{N}_.:-]+)\}$/u.exec(state.tokens[i + 1]!.content) : null
      if (!own) return
      state.tokens[i + 1]!.content = state.tokens[i + 1]!.content.slice(0, own.index)
      token.meta = { id: own[1] }
    })
  })

  // Headings get an id and an anchor link; ids are unique within the page.
  md.core.ruler.push('cl_anchors', (state) => {
    const used = new Set<string>()
    // #1970: ids written out ({#intro-1}) are reserved first, so a made one never takes one and pushes it to -1-1
    const written = new Set(state.tokens.flatMap((t) => (t.type === 'heading_open' && (t.meta as { id?: string } | null)?.id ? [(t.meta as { id: string }).id] : [])))
    const wraps: [(typeof state.tokens)[number], (typeof state.tokens)[number]][] = []
    state.tokens.forEach((token, i) => {
      if (token.type !== 'heading_open') return
      const inline = state.tokens[i + 1]!
      const text = textOf(inline.children).trim()
      const own = (token.meta as { id?: string } | null)?.id
      const base = own ?? (options.slugify ?? slugify)(text)
      let id = base
      for (let n = 1; used.has(id) || (!own && written.has(id)); n++) id = `${base}-${n}`
      used.add(id)
      token.attrSet('id', id)
      token.attrSet('tabindex', '-1')
      // The page title keeps its id, but no anchor link: it would only repeat the heading for screen readers.
      if (token.tag === 'h1') return
      // #916·9a: the link follows the heading, in a wrapper with it, so the heading's accessible name is its text alone
      // (inside it, every heading read "Install it Permalink to Install it").
      const open = new state.Token('html_block', '', 0)
      open.content = HEADING_WRAP
      const close = new state.Token('html_block', '', 0)
      close.content = `<a class="header-anchor" href="#${escapeHtml(id)}" aria-label="Permalink to ${escapeHtml(text)}">#</a></div>\n`
      wraps.push([token, open], [state.tokens[i + 2]!, close])
    })
    for (const [at, html] of wraps) {
      const k = state.tokens.indexOf(at)
      state.tokens.splice(at.type === 'heading_open' ? k : k + 1, 0, html)
    }
  })
  // The site's own markdown-it plugins last, so they can change what a built-in renders (#914·9)
  for (const entry of options.use ?? []) {
    const [plugin, ...args] = typeof entry === 'function' ? [entry] : entry
    md.use(plugin, ...args)
  }
  return md
}

/**
 * Frontmatter `image` (the social card), `lastmod` (the sitemap's date for the page), `jsonLd` (an object or a list), `head: [[tag, attrs, content?]]` and `titleTemplate: false` (the title as written), and with no layout to pass them to (`bare`) the title and description, as <cl-head>, which
 * the server moves into the page's <head>.
 */
function pageHead(data: Record<string, unknown>, title: string | undefined, bare = false): string {
  const tags: string[] = []
  if (data.titleTemplate === false && title !== undefined) tags.push(`<title template="false">${escapeHtml(title)}</title>`)
  // No layout receives the title and description (layout: false, or only folder layouts): they go in the head
  // here, the title with the site's template (data-cl-template), as a layout's own <title> would get it.
  else if (bare && title !== undefined) tags.push(`<title data-cl-template>${escapeHtml(title)}</title>`)
  if (bare && typeof data.description === 'string') tags.push(`<meta name="description" content="${escapeHtml(data.description)}">`)
  if (data.sitemap === false) tags.push('<meta name="sitemap" content="false">')
  // lastmod: the page's date in the sitemap (over git's). YAML may read a bare date as a Date.
  const lastmod = data.lastmod instanceof Date ? data.lastmod.toISOString().slice(0, 10) : typeof data.lastmod === 'string' ? data.lastmod : undefined
  if (lastmod !== undefined) tags.push(`<meta name="sitemap:lastmod" content="${escapeHtml(lastmod)}">`)
  if (typeof data.image === 'string') tags.push(`<meta property="og:image" content="${escapeHtml(data.image)}">`)
  const raws: string[] = [] // scripts: raw text, kept out of staticHtml
  for (const entry of Array.isArray(data.head) ? data.head : []) {
    const [tag, attrs = {}, content] = entry as [string, Record<string, unknown>, string?]
    if (typeof tag !== 'string' || !/^[a-z]+$/.test(tag)) continue
    const a = staticHtml(Object.entries(attrs).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`)).join(''))
    if (tag === 'script') {
      // A script's content is raw text: never HTML-escaped (browsers don't decode it). JSON-LD stays static JSON ({{
      // only occurs inside its strings, where \u007b keeps it from reading as a hole); any other script is an inline
      // script, which the template compiler writes out exactly.
      const raw = content ?? ''
      raws.push(attrs.type === 'application/ld+json' ? `<script${a}>${raw.replace(/\{\{/g, '{\\u007b')}</script>` : `<script inline${a}>${raw}</script>`)
      continue
    }
    tags.push(['meta', 'link', 'base'].includes(tag) && content === undefined ? `<${tag}${a}>` : `<${tag}${a}>${escapeHtml(content ?? '')}</${tag}>`)
  }
  // JSON-LD isn't HTML: it skips staticHtml (entities aren't decoded in a script). {{ only occurs inside JSON strings,
  // where \u007b keeps the template compiler from reading it as a hole.
  const ld = [data.jsonLd ?? []].flat().map((value) => `<script type="application/ld+json">${JSON.stringify(value)
    .replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`).replace(/\{\{/g, '{\\u007b')}</script>`)
  return tags.length || raws.length || ld.length ? `<cl-head>${staticHtml(tags.join(''))}${raws.join('')}${ld.join('')}</cl-head>` : ''
}

/** Markdown output is static HTML: anything a .tscl template would read as syntax ({{ }}, @if …) is escaped. */
// A style's text as CSS that reads as no template syntax (#2047 review), the same in CSS: each { before another is
// written {\ (so {{{ is {\{\{), and an @ before a directive's name \40 (CSS's escape for @; a nested <style> is read
// as template text inside a layout, where @if (…) {…} would run). No CSS at-rule has those names.
const cssText = (css: string) => css.replace(/\{(?=\{)/g, '{\\').replace(/@(?=(?:if|else|for|empty|await|then|catch|slot|placeholder|transition)\b)/g, '\\40 ')

function staticHtml(html: string): string {
  const inertText = (s: string) => s.replace(/\{\{/g, '&#123;&#123;').replace(/@/g, '&#64;')
  // A verbatim element's content is already shown as text by the compiler: escaping it here would show the entities.
  // Its opening tag is still escaped (attributes can hold holes), and only an attribute named verbatim counts
  // (values are dropped before looking). The content ends at the first </tag>, as in the compiler.
  // A <style> or <script> is raw text too (#2047): browsers decode no entities there, so &#64;media is broken CSS.
  // A style's {{ is written {\{ (the same in CSS) so it reads as no hole; a script is an inline script, written out
  // exactly where it stands (a plain <script> would be the page's component script), JSON-LD static JSON as in the head.
  let out = ''
  let at = 0
  for (const m of html.matchAll(/<([\w-]+)(\s[^>]*)?>/g)) {
    const tag = m[1]!.toLowerCase()
    const names = (m[2] ?? '').replace(/=\s*("[^"]*"|'[^']*'|[^\s>]*)/g, '')
    const verbatim = /(^|\s)verbatim(?=[\s/]|$)/.test(names)
    if (m.index < at || !(verbatim || tag === 'style' || tag === 'script')) continue
    const start = m.index + m[0].length
    const close = html.indexOf(`</${m[1]}>`, start)
    if (close === -1) continue
    const content = html.slice(start, close)
    if (verbatim) out += inertText(html.slice(at, start)) + content
    else if (tag === 'style') out += inertText(html.slice(at, start)) + cssText(content)
    else {
      const ld = /\btype\s*=\s*["']?application\/ld\+json\b/i.test(m[2] ?? '')
      const open = ld || /(^|\s)inline(?=[\s/]|$)/.test(names) ? m[0] : `<${m[1]} inline${m[2] ?? ''}>`
      out += inertText(html.slice(at, m.index)) + inertText(open) + (ld ? content.replace(/\{\{/g, '{\\u007b') : content)
    }
    at = close
  }
  return out + inertText(html.slice(at))
}

// Code in Markdown: fences, then inline spans. What's inside stays text (a tag in an example is no component).
const CODE = /(?:^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\1[`~]*[ \t\r]*(?=\n|$)|$)|(`+)[\s\S]*?[^`]\2(?!`)/

// HTML's own elements: never taken for a component, even if a file has the name.
const HTML_TAGS = new Set('a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr svg math'.split(' '))

/**
 * Imports for the components a page uses by tag (`markdown({ components })`): a tag naming `<dir>/<tag>.tscl` (or the
 * kebab-case file of a camelCase tag), in the first folder that has it. Tags already imported, HTML's own and those in
 * code are skipped; an unknown camelCase tag (no HTML element has capitals) is an error naming the page.
 */
function autoImports(body: string, dirs: string[], root: string, file: string, imported: Set<string>): string[] {
  const out: string[] = []
  const seen = new Set(imported)
  // Not in code, an HTML comment or a script or style (#2050), found in one pass so each is read where the page has it
  // (#2050 review): the leftmost wins, so <!-- in code or a script's string starts no comment, nor does an escaped
  // \<!--, and an unclosed one hides nothing. A tag's name ends at a space, / or > (<Jane.Doe@example.com> and
  // <HTTPS://example.com> are autolinks).
  const text = body.replace(new RegExp(`${CODE.source}|${UNESCAPED.source}<!--[\\s\\S]*?-->|<(script|style)\\b[^>]*>[\\s\\S]*?<\\/\\3>`, 'gi'), '')
  for (const [, name] of text.matchAll(new RegExp(UNESCAPED.source + /<([A-Za-z][\w-]*)(?=[\s/>]|$)/.source, 'g'))) {
    if (seen.has(name!) || HTML_TAGS.has(name!)) continue
    seen.add(name!)
    const kebab = name!.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    const found = dirs.flatMap((dir) => [name!, kebab].map((f) => `${dir.replace(/\/$/, '')}/${f}.tscl`)).find((f) => existsSync(resolve(root, '.' + f)))
    if (found) out.push(`@import ${name} from '${found}'`)
    else if (/[A-Z]/.test(name!)) throw new Error(`${file}: <${name}> is not a component in ${dirs.join(', ')} (check the name, or @import it)`)
  }
  return out
}

/**
 * Component tags (and any tag with [prop] or (event) bindings) aren't valid CommonMark HTML, so markdown-it would
 * escape them. They are swapped for HTML comments, which it passes through, and put back after rendering.
 */
function protectTags(body: string, components: Set<string>, saved: string[]): { body: string; restore(html: string): string } {
  // Code (fences, then inline spans) is matched first and kept as written: a tag in an example stays text.
  // ponytail: indented code blocks aren't recognised; use a fence to show a component tag in code.
  const code = CODE
  const tag = new RegExp(UNESCAPED.source + /<\/?([A-Za-z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/.source)
  const out = body.replace(new RegExp(`${code.source}|${tag.source}`, 'g'), (match, _fence, _ticks, name: string | undefined, attrs: string) => {
    if (name === undefined) return match
    const tag = match
    if (!components.has(name) && !/\s[[(]/.test(attrs)) return tag
    saved.push(tag)
    return `<!--cl-tag-${saved.length - 1}-->`
  })
  return { body: out, restore: (html) => html.replace(/<!--cl-tag-(\d+)-->/g, (_, i: string) => saved[Number(i)]!) }
}

/**
 * Markdown pages as a page source: `src/pages/**\/*.md` become pages, rendered in your layout, with frontmatter, headings
 * with anchors, highlighted code, `::: tip` blocks, components imported at the top, and (in lessons) quizzes.
 * Build-time only: nothing of it reaches the browser.
 * @example
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from 'vite'
 * import clarusjs from 'clarusjs/vite'
 * import markdown from '@clarusjs/content'
 *
 * export default defineConfig({
 *   plugins: [clarusjs({ sources: [markdown({ layout: '/src/layouts/docs.tscl' })] })],
 * })
 * ```
 * @see https://clarusjs.com/reference/content#markdown
 */
export default function markdown(options: MarkdownOptions = {}): Source & ClarusPlugin {
  if (options.titleSlot !== undefined && !/^[a-z][\w-]*$/i.test(options.titleSlot)) throw new Error(`@clarusjs/content: titleSlot ${JSON.stringify(options.titleSlot)} isn't a slot name (letters, digits, - and _)`)
  if (options.langs?.length) addLanguages(options.langs)
  const md = renderer(options)
  const source: Source & ClarusPlugin = {
    // Also a clarusjs plugin: plugins: [clarusjs(), markdown()] adds it as a page source (one in sources wins).
    name: '@clarusjs/content',
    clarusjs: { setup: (ctx) => ctx.extend({ sources: [source] }) },
    extension: '.md',
    toTscl(code, file, context) {
      const { route } = context
      // ---\nyaml\n---: the page's frontmatter.
      // #1970: a byte-order mark first (some editors on Windows save one) is no text; an empty block (---\n---) is none
      if (code.charCodeAt(0) === 0xfeff) code = code.slice(1)
      const front = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/.exec(code)
      const data = validateFrontmatter(frontmatterOf(front?.[1], file, context.root), options.schema, file, context.root)
      // Snippets and includes first: what they bring in is Markdown like the rest of the page.
      let body = expand(front ? code.slice(front[0].length) : code, file, context)
      // @import lines at the top pass through, so components can be used in the Markdown.
      const imports: string[] = []
      for (;;) {
        const line = /^[ \t]*(@import\b[^\n]*)\n|^[ \t]*\n/.exec(body)
        if (!line) break
        if (line[1]) imports.push(line[1].trim())
        body = body.slice(line[0].length)
      }
      // Components used by tag, from the configured folders (explicit imports win).
      if (options.components) {
        const explicit = new Set(imports.map((line) => /^@import\s+([A-Za-z_$][\w-]*)\s+from/.exec(line)?.[1]).filter((n): n is string => !!n))
        imports.push(...autoImports(body, [options.components].flat(), context.root, file, explicit))
      }
      // Blocks rendered through a component need it imported.
      if (options.container && !imports.some((line) => new RegExp(`^@import\\s+${options.container!.tag}\\s+from`).test(line))) {
        imports.unshift(`@import ${options.container.tag} from '${options.container.from}'`)
      }
      const components = new Set(imports.map((line) => /^@import\s+([A-Za-z_$][\w-]*)\s+from/.exec(line)?.[1]).filter((n): n is string => !!n))
      // cl-layout names the generated layout import (tag names must start with a letter, so not __cl_).
      if (components.has('cl-layout')) throw new Error(`${file}: cl-layout is reserved for the page's layout; import the component under another name`)
      if (options.quiz && /^\s*:{3,}\s*quiz\b/m.test(body) && !imports.some((line) => new RegExp(`^@import\\s+${options.quiz!.tag}\\s+from`).test(line))) {
        imports.unshift(`@import ${options.quiz.tag} from '${options.quiz.from}'`)
      }
      if (options.codeGroups && /^\s*:{3,}\s*code-group(?![\w-])/m.test(body) && !imports.some((line) => new RegExp(`^@import\\s+${options.codeGroups!.tag}\\s+from`).test(line))) {
        imports.unshift(`@import ${options.codeGroups.tag} from '${options.codeGroups.from}'`)
      }
      if (options.mermaid && /^\s*(`{3,}|~{3,})\s*mermaid\b/m.test(body) && !imports.some((line) => new RegExp(`^@import\\s+${options.mermaid!.tag}\\s+from`).test(line))) {
        imports.unshift(`@import ${options.mermaid.tag} from '${options.mermaid.from}'`)
      }
      if (options.copy && !imports.some((line) => new RegExp(`^@import\\s+${options.copy!.tag}\\s+from`).test(line))) {
        imports.unshift(`@import ${options.copy.tag} from '${options.copy.from}'`)
      }
      const env = { tags: [] as string[], groups: 0, file, root: context.root, quizzes: 0, quizAllowed: data.steps === true || options.quizzes === 'everywhere' }
      const tags = protectTags(body, components, env.tags)
      let tokens = md.parse(tags.body, env)
      // steps: true (lessons): each h2 and what follows it, up to the next h2, is a <section class="step">; the
      // layout can show one at a time, and without JavaScript it is a plain page.
      if (data.steps === true && tokens.length) {
        const Token = tokens[0]!.constructor as new (type: string, tag: string, nesting: number) => (typeof tokens)[number]
        const html = (content: string) => Object.assign(new Token('html_block', '', 0), { content })
        let open = false
        tokens = tokens.flatMap((t, i) => {
          // A heading's wrapper (its permalink sits after it, #916·9a) opens the step, before the <h2>
          const h = t.content === HEADING_WRAP ? tokens[i + 1]! : t
          if (h.type !== 'heading_open' || h.tag !== 'h2' || h.level !== 0) return [t]
          if (h === t && tokens[i - 1]?.content === HEADING_WRAP) return [t]
          const before = open ? [html('</section>\n')] : []
          open = true
          return [...before, html(`<section class="step" aria-labelledby="${escapeHtml(String(h.attrGet('id') ?? ''))}">\n`), t]
        })
        if (open) tokens.push(html('</section>\n'))
      }
      const headings = tokens.flatMap((t, i) => {
        // Top-level only, like the lesson steps: a heading inside a blockquote or list isn't a section of the page.
        if (t.type !== 'heading_open' || (t.tag !== 'h2' && t.tag !== 'h3') || t.level !== 0) return []
        const text = textOf(tokens[i + 1]!.children).trim()
        return [{ id: String(t.attrGet('id') ?? ''), text, level: t.tag === 'h2' ? 2 : 3 }]
      })
      const h1 = tokens.findIndex((t: Tok & { tag: string }) => t.type === 'heading_open' && t.tag === 'h1')
      const firstHeading = h1 === -1 ? undefined : textOf(tokens[h1 + 1]!.children)
      const title = typeof data.title === 'string' ? data.title : firstHeading
      const layout = data.layout === false ? undefined : typeof data.layout === 'string' ? data.layout : options.layout
      // titleSlot (#916·9): a page that starts with its h1 gives it to the layout's slot of that name. A marker after the
      // h1 splits the rendered page; the title's braces become entities, so none ends the slot's block early.
      const TITLE = '<!--cl-title-->\n'
      const titled = Boolean(options.titleSlot && layout && h1 === 0)
      if (titled) {
        const Token = tokens[0]!.constructor as new (type: string, tag: string, nesting: number) => (typeof tokens)[number]
        const end = new Token('html_block', '', 0)
        end.content = TITLE
        tokens.splice(3, 0, end)
      }
      let rendered = tags.restore(staticHtml(md.renderer.render(tokens, md.options, env)))
      if (titled && rendered.includes(TITLE)) {
        const [head, ...rest] = rendered.split(TITLE)
        rendered = `@slot('${options.titleSlot}') {${head!.replace(/[{}]/g, (c) => (c === '{' ? '&#123;' : '&#125;'))}}` + rest.join(TITLE)
      }
      const html = pageHead(data, title, !layout) + rendered

      // layout: false in frontmatter: no layout at all, not even the folder's (#472). No layout of its own: the folder
      // and config layouts wrap it, as they do a .tscl page.
      if (data.layout === false) return ['@layout none', ...imports, html].join('\n')
      if (!layout) return [...imports, html].join('\n')
      // A spread (#658, #1172): a layout that doesn't declare a key drops it, and `clarusjs check` doesn't report a
      // spread's extra keys; a layout that declares one gets it typed. frontmatter is all of it, for layouts that read
      // their own keys (theme-docs' lessonLayout); headings are the page's h2 and h3, for "On this page".
      const props = [
        title !== undefined ? `title: ${quote(title)}` : '',
        typeof data.description === 'string' ? `description: ${quote(data.description)}` : '',
        `path: ${quote(route)}`,
        headings.length ? `headings: [${headings.map((h) => `{ id: ${quote(h.id)}, text: ${quote(h.text)}, level: ${h.level} }`).join(', ')}]` : '',
        Object.keys(data).length ? `frontmatter: JSON.parse(${quote(frontmatterJson(data, relative(context.root, file).split(sep).join('/')))})` : '',
      ].filter(Boolean).join(', ')
      // In parentheses: a page passes all of these, and its layout takes what it declares (#1172); `check` reports the
      // unknown keys of a spread written as an object literal only (#830)
      return [`@import cl-layout from '${layout}'`, ...imports, `<cl-layout [...]="({ ${props} })">${html}</cl-layout>`, ''].join('\n')
    },
  }
  return source
}
