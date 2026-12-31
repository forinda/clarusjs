import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify'
import markdown, { highlightTemplates } from '@clarusjs/content'
import texmath from 'markdown-it-texmath'
import temml from 'temml'
import { themeDocs } from '@clarusjs/theme-docs/vite.js'
import { guidePage } from './src/schemas.ts'
import { replRuntime } from './src/repl/bundle.ts'
import { noInlineStyle } from './src/lint/no-inline-style.ts'
import { offline } from './src/offline.ts'
import pkg from '../clarusjs/package.json' with { type: 'json' }

// The Auth guide's demo signs its cookie with COOKIE_SECRET (src/server.ts). Locally (dev, preview, the e2e) a fixed one
// stands in; this file doesn't run in the deployed function, so the host sets the real one.
process.env.COOKIE_SECRET ||= 'docs-local-only-not-a-production-secret'

export default defineConfig({
  // The playground's Format loads Prettier in the browser: the clarusjs plugin's `prettier` import is its browser build.
  resolve: { alias: [{ find: /^prettier$/, replacement: 'prettier/standalone' }] },
  // ES-module workers split: Format's Prettier loads on its first use, not with the compile worker. The types worker
  // imports clarusjs's declarations (virtual:repl-types), so workers get the playground's plugin too.
  worker: { format: 'es', plugins: () => [replRuntime()] },
  // Fonts stay files: Vite would inline the small subsets as data: URIs, which the site's CSP (font-src 'self') refuses.
  build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  plugins: [
    // The sidebar from src/pages, search, and llms.txt / llms-full.txt for AI tools (llmstxt.org).
    themeDocs({
      // This site's footer, in place of the theme's (a part replaced: see the Docs theme guide).
      components: { footer: '/src/theme/footer.tscl' },
      // Versioned docs (see the Versioned docs guide): archived versions in versions.json, under /v<version>/
      versions: { current: `v${pkg.version}`, links: [{ label: 'Release notes', href: '/releases' }], menu: 5, all: '/versions' },
      llms: {
        title: 'clarusjs',
        summary: 'A compiler for .tscl components: HTML rendered on the server, and small islands that attach to it in the browser, with Vite.',
        site: 'https://clarusjs.com',
      },
    }),
    // The playground's preview runtime, bundled into one string (src/repl/bundle.ts).
    replRuntime(),
    // Code blocks in .tscl pages highlighted like Markdown's (before clarusjs compiles them).
    highlightTemplates(),
    // On Netlify: the server routes as a Netlify Function (see the Deploy guide).
    netlify(),
    // A service worker for the offline demo's pages only (see the Offline guide): the rest of the site has none.
    offline({ scope: 'demos/offline/' }),
    clarusjs({
      // Rendered on every request; on Netlify, by a function (see the Server demo page).
      routes: { '/server-demo': 'server', '/tour/*': 'client', '/demos/files/*': 'client', '/members/*': 'server', '/demos/client-members': 'client', '/demos/slow-report': 'server', '/demos/persist': 'server', '/demos/page-data': 'server', '/demos/sign-in-elsewhere': 'server', '/demos/signup': 'server', '/demos/offline/me': 'server' },
      // Pages from a second folder, and a folder of endpoints only (see Other page folders in the Routing guide).
      // The error codes' explanations (#2076), the clarusjs package's own: the files `clarusjs explain CL…` prints
      pages: [{ dir: 'src/pages' }, { dir: 'src/more-pages', prefix: '/demos/folder' }, { dir: 'node_modules/clarusjs/errors', prefix: '/errors' }],
      // A passed tone-* class replaces a component's own (see Merging utility classes in the Styles guide).
      classMerge: 'src/class-merge.ts',
      api: { dirs: [{ dir: 'src/endpoints', prefix: '/api' }] },
      // The playground's # holds code (share links, Open in playground), not an id: the page is checked, the # isn't.
      links: { clientHash: ['/repl'] },
      // Moving between pages swaps the page instead of reloading it (see the Fragment navigation guide).
      fragments: true,
      // A Content-Security-Policy, reported but not enforced (see the Deploy guide): the browser tests check that no
      // page breaks it. Analytics is the one other origin.
      csp: { reportOnly: true, directives: { 'script-src': ["'self'", 'https://www.googletagmanager.com'] } },
      // `pnpm docs:check` lints templates too: the built-in rules, and this site's own (see the Lint guide).
      lintRules: [noInlineStyle],
      // ui-primitives' parts are used by name, without @import (`<ui-tabs>`; see Components from libraries).
      components: { libraries: ['@clarusjs/ui-primitives'] },
      // The public address: canonical URLs and social cards on every page (public/og.png unless a page sets its own).
      site: { url: 'https://clarusjs.com', name: 'clarusjs', image: { url: '/og.png', alt: 'The clarus.js logo, a diamond with a lightning bolt, beside "Clear, compiled views. Server HTML. JavaScript only where it is interactive."' } },
      // Every page's <head>: the title template and tags all pages share (src/head.ts adds the rest).
      head: {
        titleTemplate: '%s · clarusjs',
        tags: [
          ['link', { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' }],
          ['meta', { name: 'theme-color', content: '#0b6e70' }],
        ],
        // Structured data for search engines; each page adds its own TechArticle in the layout.
        jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'clarusjs', url: 'https://clarusjs.com' },
      },
      // EJS views for server code (#2120): src/emails/*.ejs, rendered by render() through src/engines/ejs.ts
      engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }],
      // Markdown pages (src/pages/**/*.md), rendered in the docs layout.
      sources: [markdown({
        layout: '/src/layouts/docs.tscl',
        titleSlot: 'title', // each page's h1 in the layouts' title slot: "On this page" comes after it (#916·9)
        // Components in src/components are used by tag, no @import needed (explicit imports still win).
        components: '/src/components',
        // ::: tip blocks and > [!NOTE] alerts render through the site's callout component.
        container: { tag: 'callout', from: '@clarusjs/theme-docs/callout.tscl' },
        // Every highlighted code block gets the site's copy button (an island that loads on first use).
        copy: { tag: 'copy', from: '@clarusjs/theme-docs/copy.tscl', label: true },
        // ```tscl :playground samples get an "Open in playground" link (#1390): the code in the link, no script.
        playground: { href: '/repl' },
        // ```mermaid blocks are diagrams, drawn by the theme's component when they scroll into view.
        mermaid: { tag: 'diagram', from: '@clarusjs/theme-docs/mermaid.tscl' },
        // ::: code-group sdk: groups of a name switch together, and remember the reader's pick.
        codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' },
        // Line numbers on every code block but shell commands.
        lineNumbers: true,
        // ::: quiz blocks in lessons render through the theme's quiz (its options are an island).
        quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl', slot: true },
        // Guide pages must have a title, description, sidebar group and order (src/schemas.ts).
        schema: { 'guide/**': guidePage },
        // Math: $…$ and $$…$$ become MathML when the site is built (markdown-it-texmath with Temml): no script or fonts
        // in the browser, and no stylesheet for the notation these pages use (\cancel would need Temml's CSS).
        use: [[texmath, { engine: temml, delimiters: 'dollars' }]],
      })],
    }),
  ],
})
