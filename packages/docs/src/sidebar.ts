import type { Section } from '@clarusjs/theme-docs/nav.ts'

// The sidebar's skeleton: the pages fill it (src/pages/<section>/, frontmatter `group` and `order`, read by themeDocs()
// in vite.config.ts); this sets the order of the groups and adds what isn't a Markdown page.
export const sidebar: Section[] = [
  {
    key: 'learn',
    title: 'Learn',
    icon: 'rocket', // its tab on phones (#1985)
    // #1707: the learning path in the XP gold, light and dark (the theme's --xp values: AA as text on the page)
    accent: { light: '#8a6100', dark: '#ffd23f' },
    // The header's Learn goes to your progress, not the first lesson: a returning reader continues where they left off,
    // and a new one finds "Start the Learn path" there
    href: '/learn/progress',
    groups: [{ title: 'Your first site', icon: 'rocket', items: [] }, { title: 'You', icon: 'sparkles', items: [{ title: 'Your progress', href: '/learn/progress' }] }],
  },
  {
    key: 'guide',
    menu: 'Docs', // one header entry with the others (#1354)
    icon: 'book',
    description: 'Build a site: pages, islands, forms, data and deploys', // the Docs menu opens as a panel (#1985)
    title: 'Guide',
    href: '/guide/what-is-clarusjs',
    groups: [
      // Icons and collapsed groups as designed (#369): the current page's group is always open.
      { title: 'Introduction', icon: 'info', items: [] },
      { title: 'Templates', icon: 'code', items: [{ title: 'Verbatim', href: '/guide/verbatim', order: 8 }] },
      { title: 'Interactivity', icon: 'box', items: [] },
      { title: 'Server & APIs', icon: 'layers', items: [] },
      { title: 'Site quality', icon: 'shield', collapsed: true, items: [] },
      { title: 'Build & deploy', icon: 'download', collapsed: true, items: [
        { title: 'This site, explained', href: '/guide/explained', order: 3 },
        { title: 'Server demo', href: '/server-demo', order: 4 },
      ] },
      { title: 'Tooling', icon: 'wrench', collapsed: true, items: [] },
    ],
  },
  {
    // Building a documentation site from Markdown: @clarusjs/content and the docs theme
    key: 'docs-sites',
    menu: 'Docs', // one header entry with the others (#1354)
    icon: 'file',
    description: 'Docs in Markdown with the theme: search, lessons, versions', // the Docs menu opens as a panel (#1985)
    switch: false,
    title: 'Docs sites',
    href: '/docs-sites/overview',
    groups: [
      { title: 'Getting started', icon: 'rocket', items: [] },
      { title: 'Writing', icon: 'file', items: [] },
      // A group inside a group (#1498): its pages name it in their frontmatter.
      { title: 'Theme', icon: 'layers', items: [{ title: 'Lessons', collapsed: true, items: [] }] },
      { title: 'Versions', icon: 'book', items: [] },
      { title: 'Deploying', icon: 'download', items: [] },
    ],
  },
  {
    key: 'components',
    menu: 'Docs', // one header entry with the others (#1354)
    icon: 'box',
    description: 'Accessible behaviours for dialogs, menus, fields and lists', // the Docs menu opens as a panel (#1985)
    switch: false,
    title: 'Components',
    href: '/components',
    // @clarusjs/ui-primitives' parts, styled by @clarusjs/ui (#467): a page each, with a live demo. One group named as
    // the section: listed flat, without a heading that says "Components" again (#2168)
    flat: true,
    groups: [{ title: 'Components', icon: 'box', items: [] }],
  },
  {
    key: 'reference',
    menu: 'Docs', // one header entry with the others (#1354)
    icon: 'terminal',
    description: 'Template syntax, every API and the CLI', // the Docs menu opens as a panel (#1985)
    switch: false,
    title: 'Reference',
    href: '/reference/template-syntax',
    groups: [
      { title: 'Templates', icon: 'code', items: [] },
      { title: 'APIs', icon: 'layers', items: [] },
      { title: 'Project', icon: 'file', items: [{ title: 'Error codes', href: '/errors' }, { title: 'Release notes', href: '/releases' }, { title: 'All versions', href: '/versions' }] },
    ],
  },
  {
    key: 'repl',
    switch: false, // the phone drawer's switch is Learn / Guide (Reference is in its links row: nav.ts menuLinks)
    title: 'Playground',
    href: '/repl',
    groups: [{ title: 'Playground', icon: 'terminal', items: [{ title: 'Playground', href: '/repl' }] }],
  },
]
