// This site's navigation and theme settings: what @clarusjs/theme-docs shows in the header, sidebar and footer.
import { pagesNav, type ThemeConfig } from '@clarusjs/theme-docs/nav.ts'
import pages from 'virtual:theme-docs/pages'
// Versioned docs: the version menu, from versions.json (themeDocs({ versions }) in vite.config.ts)
import versions from 'virtual:theme-docs/versions'
import { sidebar } from './sidebar.ts'

export const sections = pagesNav(sidebar, pages)

export const theme: ThemeConfig = {
  brand: { text: 'clarus', accent: '.js', logo: '/logo.svg' },
  siteUrl: 'https://clarusjs.com', image: '/og.png',
  sections,
  versions,
  // The component gallery, on a wide screen (the drawer has menuLinks)
  links: [{ label: 'UI', href: 'https://ui.clarusjs.com' }],
  menuLinks: [
    { label: 'Components', href: '/components' },
    { label: 'Docs sites', href: '/docs-sites/overview' },
    { label: 'Reference', href: '/reference/template-syntax' },
    { label: 'Releases', href: '/releases' },
    // The styled components, ready to copy: their own site.
    { label: 'UI', href: 'https://ui.clarusjs.com' },
  ],
  social: [
    { label: 'GitHub', href: 'https://github.com/forinda/clarusjs', icon: 'github' },
    { label: 'npm', href: 'https://www.npmjs.com/package/clarusjs', icon: 'npm' },
  ],
  search: true,
  // #1985: a tab bar on phones (Learn, Docs, Search, More) instead of ☰ alone
  mobileNav: 'tabs',
  // Page changes cross-fade where the browser supports view transitions (see the Navigation guide).
  viewTransitions: true,
  // Lessons are the Learn section's pages; progress stays in the browser.
  learn: { section: 'learn', progress: '/learn/progress' },
  // #region edit
  // "Edit this page": the page's source file (:file, e.g. guide/lists.md); pages also give "Last updated".
  editLink: 'https://github.com/forinda/clarusjs/edit/main/packages/docs/src/pages/:file',
  pages,
  // #endregion edit
  footer: 'MIT licensed. This site is built with clarusjs: its pages are static HTML, and only its interactive parts ship JavaScript.',
}
