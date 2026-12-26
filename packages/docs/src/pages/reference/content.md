---
title: "@clarusjs/content"
group: "APIs"
order: 6
description: "markdown(), slugify() and highlightTemplates(): Markdown pages as a page source, with every option, caveats and usage."
---

# @clarusjs/content

<p class="td-lead">Markdown pages as a page source. For the how-to, see <a href="/docs-sites/markdown-pages">Markdown pages</a>.</p>

```ts
import markdown, { slugify, vitepressSlugify, highlightTemplates } from '@clarusjs/content'
```

## markdown()

```ts
markdown(options?: MarkdownOptions): Source & ClarusPlugin
```

Turns `src/pages/**/*.md` into pages, rendered in your layout. They get:

- frontmatter;
- headings with anchors;
- highlighted code;
- `::: tip` blocks and alerts;
- components imported at the top;
- quizzes, in lessons.

It runs at build time only: nothing of it reaches the browser.

### Parameters

- **`options`** (optional):
  - **`layout`**: the layout every page renders in, root-relative (`'/src/layouts/docs.tscl'`). A page's frontmatter `layout` overrides it; `false` means none.
  - **`container`** (`{ tag, from }`): render `::: tip` blocks and alerts through your own component, as `<tag [type]="'tip'">`, with a custom title in its `title` slot. Without it they're plain HTML.
  - **`titles`**: block titles, to translate them (`{ tip: 'Astuce', note: 'Remarque' }`).
  - **`copy`** (`{ tag, from, label? }`): put your copy component in every code block. With `label: true` it also gets a `label` prop: the block's title, else its language, to use in the button's accessible name ("Copy code: a.ts"). The component must declare `label` then; theme-docs' `@clarusjs/theme-docs/copy.tscl` does.
  - **`playground`** (`{ href, label? }`): a code block marked `:playground` (```` ```tscl :playground ````) gets an "Open in playground" link to `href`, the code in its hash (deflate-raw, base64url), as the clarusjs playground reads share links. Plain HTML, no script; style it with `.open-playground` (theme-docs places it beside Copy). `label` renames it.
  - **`codeGroups`** (`{ tag, from }`): your sync component in each named code group (`::: code-group sdk`), and in each other group with `attach="visible"` (for a group whose tabs scroll); theme-docs ships one, `@clarusjs/theme-docs/code-tabs.tscl`. See [Synced tabs](/docs-sites/code-blocks#synced-tabs).
  - **`mermaid`** (`{ tag, from }`): ` ```mermaid ` blocks become `<pre class="mermaid">` with your diagram component before each (`attach="visible"`: it draws as the diagram's top comes into view); theme-docs ships one, `@clarusjs/theme-docs/mermaid.tscl`. See [Diagrams](/docs-sites/diagrams).
  - **`lineNumbers`** (`boolean`): number the lines of every code block except shell commands (`sh`, `bash`, `shell`, `zsh`, `console`, `powershell`, `ps1`). A shell script, with a file title (`[deploy.sh]`) or a `#!` first line, is numbered. `:no-line-numbers` after the language turns one block off.
  - **`langs`**: languages to load up front, Shiki's by name (`['rust']`, where a typo fails the build) or grammars of your own. Without it, every language Shiki has is still highlighted, loaded the first time a page uses it; one Shiki doesn't have is plain text. See [Code](/docs-sites/code-blocks#code).
  - **`components`**: a folder of components a page uses by tag without importing them, root-relative (`'/src/components'`), or several, searched in order. `<counter />` imports `counter.tscl`, `<todo-summary />` `todo-summary.tscl`. An explicit `@import` wins, an unknown camelCase tag fails the build, and tags in code stay text. See [Components in Markdown](/docs-sites/components).
  - **`quiz`** (`{ tag, from, slot? }`): render `::: quiz` blocks through your quiz component (an island), as `<tag [name] [question] [options] [answer]>` with the explanation as its content. With `slot: true`, a question with inline Markdown (code, emphasis, links) also fills the component's `question` slot with that HTML. The component then needs `<slot name="question">{{ props.question }}</slot>`, which theme-docs' quiz has. Without `slot`, the question is plain text in `[question]`. Without the option, quizzes are static HTML that works without JavaScript.
  - **`quizzes`** (default `'lessons'`): `::: quiz` is for lessons (frontmatter `steps: true`); `'everywhere'` allows it on any page.
  - **`schema`**: validate each page's frontmatter, with one [Standard Schema](https://standardschema.dev) or one per folder (`{ 'guide/**': Guide, 'blog/*.md': Post }`, where the first matching glob wins).
  - **`slugify`**: makes heading ids from the heading's text, `(text: string) => string`; default [`slugify()`](#slugify). A site moving from VitePress passes [`vitepressSlugify`](#vitepressslugify) to keep its anchors. A heading's `{#id}` still wins.
  - **`titleSlot`** {since=0.17.0}: a slot name, such as `'title'`. A page that starts with its `<h1>` puts it in the layout's slot of that name, so the layout can place things between the title and the rest. Every layout a Markdown page uses must render the slot (one that wraps another passes it on: `@slot('title') {<slot name="title"></slot>}`). See [the docs theme](/docs-sites/docs-theme#use-it).
  - **`use`** {since=0.17.0}: markdown-it plugins of your own, each a plugin or `[plugin, ...options]` as `md.use()` takes them, run after the built-in ones. Their output is static HTML, escaped like the rest of the page. See [Plugins of your own](/docs-sites/markdown-pages#plugins-of-your-own), with math as the example.

### Returns

A page source (see [Page sources](/reference/vite-plugin#page-sources)) that is also a [clarusjs plugin](/reference/plugins). Use it either way:

- in Vite's `plugins`, after `clarusjs()`: `plugins: [clarusjs(), markdown()]`;
- in the `sources` option: `clarusjs({ sources: [markdown()] })`.

Both build the same pages. If both are set, the one in `sources` wins.

### Caveats

- **A page that fails its schema fails the build,** naming the file and each problem. The schema's output, with its defaults and coercions, is what the page gets.
- **Schemas must be synchronous,** as most are.
- **One Markdown source per app.** Two `markdown()` in `plugins` are the same plugin: the first is used.

### Trust

A Markdown page is code, like a `.tscl` file: it's built into the site as its author wrote it. Take pages only from authors you'd let edit the site.

- **HTML is kept.** markdown-it runs with `html: true`, so HTML written in a page (`<div>`, `<iframe>`, an `onclick` attribute) goes into the page as written.
- **Frontmatter `head` adds tags** to the page's `<head>`, scripts included: `[script, { src: 'https://…' }]` loads one, and a script's content is written as it is ([Head and SEO](/docs-sites/head-and-seo)).
- **Template syntax stays text.** `{{ }}` and `@` in the Markdown are written as entities, so a page can't read the build's values or add blocks. Components are used only as the page imports or names them.
- **Frontmatter values** that fill tags (`title`, `description`, `image`, `head` attributes) are escaped.

For content from visitors, render it from data in a template, where it's escaped, or clean it first: see [Security](/guide/security#showing-rich-text).

### Usage

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import markdown from '@clarusjs/content'

export default defineConfig({
  plugins: [clarusjs(), markdown({ layout: '/src/layouts/docs.tscl' })],
})
```

## slugify()

```ts
slugify(text: string): string
```

A heading's anchor: lowercase, accents and punctuation removed, words joined by `-`. It's what headings' ids are made of, so a link to a section can be built from its title.

```ts
slugify('Getting started!') // 'getting-started'
```

## vitepressSlugify()

```ts
vitepressSlugify(text: string): string
```

VitePress's heading ids, for `markdown({ slugify: vitepressSlugify })`: accents removed, each run of spaces and punctuation one `-`, an underscore before a leading digit. Where `slugify()` drops punctuation, this one keeps a dash in its place, so a site ported from VitePress keeps the anchors other pages link to.

```ts
vitepressSlugify('HTTPS and HTTP/2') // 'https-and-http-2' (slugify(): 'https-and-http2')
```

## highlightTemplates()

```ts
highlightTemplates(): Plugin
```

A Vite plugin that highlights code blocks in `.tscl` templates at build time, with the same Shiki setup as Markdown pages. Add it before clarusjs, and mark each block with its language: `<pre><code verbatim lang="ts">…</code></pre>`. See [Code in templates](/docs-sites/code-blocks#code-in-templates).

```ts
// vite.config.ts
import clarusjs from 'clarusjs/vite'
import markdown, { highlightTemplates } from '@clarusjs/content'

export default defineConfig({ plugins: [highlightTemplates(), clarusjs({ sources: [markdown()] })] })
```
