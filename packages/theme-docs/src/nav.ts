// The theme's settings and the navigation helpers the layout uses. Server-only: the layout is static HTML. Lists are
// readonly, as a template's inputs are: the layout passes its config to these helpers as it gets it.

/** A sidebar entry; `order` sorts it within its group (lowest first, then by title). */
/**
 * A sidebar entry. `badge`: a short label beside it ("New"), also from a page's frontmatter. For a lesson (#371): `xp`,
 * what it can earn (from its steps and quizzes), and `minutes` (frontmatter), shown in the Learn path.
 */
export type Item = { title: string; href: string; order?: number; badge?: string; xp?: number; minutes?: number }
/** The icons a sidebar group can show (#369). */
export type GroupIcon = 'info' | 'code' | 'box' | 'shield' | 'download' | 'book' | 'terminal' | 'sparkles' | 'layers' | 'wrench' | 'rocket' | 'file' | 'form' | 'pointer' | 'table' | 'panel' | 'overlay' | 'menu' | 'chart' | 'message' | 'image' | 'grid'
/**
 * A sidebar group. `icon`: shown beside its title (top-level groups only). `collapsed`: closed until opened (the groups
 * holding the current page are always open). `items`: pages, and groups inside it, to any depth (#1498).
 */
export type Group = { title: string; icon?: GroupIcon; collapsed?: boolean; items: readonly (Item | Group)[] }

/**
 * A group inside a group's items, rather than a page. Generic so it narrows a template's (deeply readonly) inputs too,
 * both ways: TypeScript doesn't take a readonly copy of the recursive `Group` as a `Group` when narrowing the else.
 */
export function isGroup<T extends Item | Group>(entry: T): entry is Extract<T, { items: unknown }> {
  return 'items' in entry
}

/** A group's pages at every depth, in sidebar order. */
export function pagesIn(items: readonly (Item | Group)[]): Item[] {
  return items.flatMap((i) => (isGroup(i) ? pagesIn(i.items) : [i]))
}

/** Whether the page is in the group, at any depth (the groups shown open). */
export function holds(group: Group, path: string): boolean {
  return pagesIn(group.items).some((i) => i.href === path)
}
/** A top-level part of the docs (Guide, Reference): its own sidebar groups. */
/**
 * A top-level section. `switch: false` leaves it out of the phone drawer's switch (#370; link it with `menuLinks`).
 * `menu`: sections with the same menu name share one header entry, a menu of their links (#1354).
 */
export type Section = {
  key: string; title: string; href: string; switch?: boolean; menu?: string; groups: readonly Group[]
  /**
   * One line about the section (#1985). A header menu with a described section opens as a wide panel (a mega-menu):
   * each section with its `icon`, title and description. Without any, the menu stays a compact list.
   */
  description?: string
  /** The section's icon in a mega-menu panel (#1985), by name as a group's. */
  icon?: GroupIcon
  /**
   * The sidebar as one list of links, without group headings (#2168): for a section of a few pages, where a group's
   * heading and box sit mostly empty. Its pages keep their groups' order; groups still name them in the crumb.
   */
  flat?: boolean
  /** A shorter title for the phone tab bar (#1985, `mobileNav: 'tabs'`): `tab: 'Docs'` for "Documentation". */
  tab?: string
  /** The section's own accent (#1707): a colour, or one each for light and dark. Its pages carry it on `<body>`, with `data-section`. */
  accent?: string | { light: string; dark: string }
}

/** One header entry: a section, or (`menu` set) the sections that share that menu name. */
export type TopEntry = { menu?: string; sections: Section[] }

/** The header's entries, in section order: a menu stands where the first of its sections is (#1354). */
export function topNav(sections: readonly Section[]): TopEntry[] {
  const entries: TopEntry[] = []
  for (const section of sections) {
    const menu = section.menu ? entries.find((e) => e.menu === section.menu) : undefined
    if (menu) menu.sections.push(section)
    else entries.push(section.menu ? { menu: section.menu, sections: [section] } : { sections: [section] })
  }
  return entries
}
/** One tab of the phone tab bar (#1985). */
export type Tab = { label: string; href: string; icon?: GroupIcon; current: boolean }

/**
 * The phone tab bar's tabs (#1985, `mobileNav: 'tabs'`): the header's first two entries (a menu counts as one, and goes
 * to its section holding the current page, else its first), then Search and More are the bar's own. `more`: what More
 * holds besides them: the other entries and the header's and drawer's links, each address once.
 */
export function tabsOf(config: Pick<ThemeConfig, 'sections' | 'links' | 'menuLinks'>, path = '/'): { tabs: Tab[]; more: { label: string; href: string }[] } {
  const current = sectionKey(config.sections, path)
  const entries = topNav(config.sections)
  const tabs = entries.slice(0, 2).map((e): Tab => {
    const here = e.sections.find((s) => s.key === current)
    const first = e.sections[0]!
    const icon = (here ?? first).icon
    // only what's set: an app under exactOptionalPropertyTypes checks this source too (#2244)
    return { label: e.menu ?? first.tab ?? first.title, href: (here ?? first).href, ...(icon && { icon }), current: !!here }
  })
  const seen = new Set(tabs.map((t) => t.href))
  const more: { label: string; href: string }[] = []
  for (const e of entries.slice(2)) for (const s of e.sections) if (!seen.has(s.href)) { seen.add(s.href); more.push({ label: s.title, href: s.href }) }
  for (const l of [...(config.links ?? []), ...(config.menuLinks ?? [])]) if (!seen.has(l.href)) { seen.add(l.href); more.push({ label: l.label, href: l.href }) }
  return { tabs, more }
}

/**
 * The tab bar's More sheet (#1985): `tiles`, the sections of the menu holding the current page (a menu the tab bar
 * shows only as one tab); `panels`, the other menus, each opening as a panel of its sections; `links`, the other
 * entries and the header's and drawer's links. Each address once, none of the tabs'.
 */
export function moreOf(config: Pick<ThemeConfig, 'sections' | 'links' | 'menuLinks'>, path = '/'): {
  tiles: { title: string; href: string; icon?: GroupIcon; description?: string; current: boolean }[]
  panels: { key: string; title: string; links: { label: string; href: string }[] }[]
  links: { label: string; href: string }[]
} {
  const current = sectionKey(config.sections, path)
  const entries = topNav(config.sections)
  const seen = new Set(tabsOf(config, path).tabs.map((t) => t.href))
  const home = entries.find((e) => e.menu && e.sections.some((s) => s.key === current))
  const tiles = (home?.sections ?? []).map((s) => ({ title: s.title, href: s.href, ...(s.icon && { icon: s.icon }), ...(s.description !== undefined && { description: s.description }), current: s.key === current }))
  for (const t of tiles) seen.add(t.href)
  const panels: { key: string; title: string; links: { label: string; href: string }[] }[] = []
  const links: { label: string; href: string }[] = []
  for (const e of entries) {
    if (e === home) continue
    const own = e.sections.filter((s) => !seen.has(s.href) && !!seen.add(s.href))
    if (!own.length) continue
    if (e.menu) panels.push({ key: e.sections[0]!.key, title: e.menu, links: own.map((s) => ({ label: s.title, href: s.href })) })
    else links.push(...own.map((s) => ({ label: s.title, href: s.href })))
  }
  for (const l of [...(config.links ?? []), ...(config.menuLinks ?? [])]) if (!seen.has(l.href)) { seen.add(l.href); links.push({ label: l.label, href: l.href }) }
  return { tiles, panels, links }
}

/** Whether a header entry opens as a mega-menu panel (#1985): a menu with at least one described section. */
export function isMega(entry: TopEntry): boolean {
  return !!entry.menu && entry.sections.some((s) => !!s.description)
}
export type Social = { label: string; href: string; icon: 'github' | 'npm' | 'link' }

/**
 * What the drawer lists besides its section switch (#1983): every header entry the switch doesn't hold, a menu of
 * sections as one group (open on a page of one of its sections), then the header's links, the drawer's own links and the social links; each address once.
 * So any header item is reachable where the header hides its links (below 1024px).
 */
export function drawerNav(config: Pick<ThemeConfig, 'sections' | 'links' | 'menuLinks' | 'social'>, path = '/'): { menus: { title: string; open: boolean; links: { label: string; href: string }[] }[]; links: { label: string; href: string }[] } {
  const current = sectionKey(config.sections, path)
  const seen = new Set(config.sections.filter((s) => s.switch !== false).map((s) => s.href))
  const fresh = (l: { href: string }) => !seen.has(l.href) && !!seen.add(l.href)
  const menus: { title: string; open: boolean; links: { label: string; href: string }[] }[] = []
  const links: { label: string; href: string }[] = []
  for (const e of topNav(config.sections)) {
    const own = e.sections.map((s) => ({ label: s.title, href: s.href })).filter(fresh)
    if (!own.length) continue
    // Open when it holds the current page's section (one in the switch aside)
    if (e.menu) menus.push({ title: e.menu, open: e.sections.some((s) => s.key === current && own.some((l) => l.href === s.href)), links: own })
    else links.push(...own)
  }
  for (const l of [...(config.links ?? []), ...(config.menuLinks ?? []), ...(config.social ?? [])]) if (fresh(l)) links.push({ label: l.label, href: l.href })
  return { menus, links }
}
/** A heading on the page, for "On this page". */
export type Heading = { id: string; text: string; level: number }

/**
 * What a site's layout passes to a theme's `layout.tscl`: the contract a theme implements (#362). `config` and
 * `title` always; the rest optional, with the defaults the docs theme uses. A theme's layout also has the slots
 * `sidebar-top`, `sidebar-bottom`, `content-top`, `content-bottom` and `footer`, beside its default one.
 * @see https://clarusjs.com/docs-sites/writing-a-theme
 */
export type LayoutInputs = {
  config: ThemeConfig
  title: string
  description?: string
  /** The page's sidebar entry (default '/'). */
  path?: string
  /** The page's own route, when it differs from its sidebar entry. */
  source?: string
  /** The page's own address, when path names its sidebar entry instead. */
  url?: string
  /** The page's h2 and h3, for "On this page". */
  headings?: Heading[]
  /** A tool rather than a page: no sidebar, crumb or footers. */
  app?: boolean
  /** Content as wide as the page allows, instead of the reading column. */
  wide?: boolean
  /** The page's frontmatter: `toc`, `prev`, `next`, `editLink` and `lastUpdated: false` turn those off, `wide: true` widens it. */
  frontmatter?: Record<string, unknown>
}

/** What a page's frontmatter turns off (`toc: false`…) or on (`wide: true`), for the layout's parts (#915). */
export function pageParts(frontmatter: Record<string, unknown> | undefined, wide = false) {
  const on = (key: string) => frontmatter?.[key] !== false
  return { toc: on('toc'), prev: on('prev'), next: on('next'), edit: on('editLink'), updated: on('lastUpdated'), wide: wide || frontmatter?.['wide'] === true }
}

export type ThemeConfig = {
  /** The site's name in the header: `{ text: 'clarus', accent: '.js' }` shows the accent in the brand colour. */
  brand: { text: string; accent?: string; logo?: string }
  /** The site's public address, for structured data (no trailing slash). */
  siteUrl?: string
  /**
   * The site's social card picture, a full URL or a path from the site's root (as the clarusjs plugin's `site.image`):
   * each page's TechArticle JSON-LD says it as its image.
   */
  image?: string
  /** The pages' language, as `<html lang>` (default 'en'). */
  lang?: string
  /**
   * The theme's own text in the site's language (#1671): "On this page", the search, the copy button, the menu… Each
   * key not given stays English (marked `lang="en"` on a site in another language). `{n}`, `{query}`, `{label}` and
   * `{version}` are filled in.
   */
  labels?: Partial<Labels>
  sections: readonly Section[]
  /** Icon links at the right of the header (GitHub, npm…). */
  social?: readonly Social[]
  /** Text links at the bottom of the phone drawer, before the social links (Reference, Releases…) (#370). */
  menuLinks?: readonly { label: string; href: string }[]
  /**
   * Links in the header after the section links, from 700px wide (the phone drawer has `menuLinks`): the project's
   * other sites, such as its docs and its component gallery. Shown with ↗.
   */
  links?: readonly { label: string; href: string }[]
  /**
   * "Edit this page": a pattern where `:file` is the page's source file under src/pages (`guide/start.md`, found in
   * `pages`), or a function of the route (the page's source route, for dynamic pages). None without it.
   */
  editLink?: string | ((path: string) => string)
  /** The pages as themeDocs() reads them: source files for `editLink` patterns, and "Last updated" dates. */
  pages?: readonly PageInfo[]
  /**
   * Learn: the section whose pages are lessons, and its progress page (not a lesson). Progress, XP and badges are
   * kept in the browser (localStorage); an XP chip shows in lesson headers and on the section's pages. `layout`: from
   * 1024px a step's code goes in a side column beside its text (`'split'`, the default; `'split-reverse'` puts it on
   * the left); `'stacked'` keeps it inline; `'stacked-reverse'` puts it under the step's heading, above the text. A
   * lesson can pick its own with frontmatter `lessonLayout:`.
   */
  learn?: { section: string; progress: string; layout?: LessonLayout }
  /** A search button (and Ctrl/⌘K, /) in the header; the index comes from the themeDocs() Vite plugin. */
  search?: boolean
  /**
   * How a `::: code-group`'s tabs lay out when they don't fit: `'wrap'` onto more rows (the default), or `'scroll'`, one
   * row that scrolls sideways with the code staying in place. A group's own `:scroll` or `:wrap` wins.
   */
  codeGroups?: 'wrap' | 'scroll'
  /**
   * Page changes animate as view transitions where the browser has them (a cross-fade; `::view-transition-*` rules in
   * the site's CSS change it). Needs fragment navigation or client routes; no animation with reduced motion.
   */
  viewTransitions?: boolean
  /**
   * Phone navigation below 1024px (#1985): `'drawer'` (the default) keeps ☰ and its drawer; `'tabs'` adds a tab bar at
   * the bottom: the header's first two entries (`tab` shortens a section's title there), Search and More. Lessons keep
   * their own bar at the bottom instead.
   */
  mobileNav?: 'drawer' | 'tabs'
  /** The site footer's text. */
  footer?: string
  /**
   * Versioned docs: a version menu at the top of the sidebar, and links into archived versions load their pages. Pass
   * `import versions from 'virtual:theme-docs/versions'` (themeDocs({ versions }) serves it; null without the option).
   * @see https://clarusjs.com/docs-sites/versioned-docs
   */
  versions?: Versions | null
}

/** The version menu's data, as themeDocs({ versions }) serves it. */
export type Versions = {
  /** The live docs' version, as shown ('v0.20.0'). */
  current: string
  /** The archived versions served, newest first (version '0.19' is at /v0.19/), with the tag each was built from. */
  archived: readonly { version: string; tag: string }[]
  /** More rows at the end of the menu. */
  links: readonly { label: string; href: string }[]
  /** At most this many archived versions in the menu; the rest through `all`. */
  menu?: number
  /** A page listing every version: an "All versions" row in the menu. */
  all?: string
}

const none: Item = { title: '', href: '' }
const flat = (section: Section) => section.groups.flatMap((g) => pagesIn(g.items))

/**
 * The style `<body>` carries on a page of a section with an accent (#1707): `--td-accent`, and its tint from it on the
 * same element, mixed in oklab (oklch would swing a gold to a tinted dark background's hue). Undefined elsewhere. On `<body>`, so a fragment swap or a client navigation brings the new page's.
 */
export function sectionAccent(sections: readonly Section[], path: string): string | undefined {
  const accent = sections.find((s) => s.key === sectionKey(sections, path))?.accent
  if (!accent) return undefined
  const value = typeof accent === 'string' ? accent : `light-dark(${accent.light}, ${accent.dark})`
  return `--td-accent: ${value}; --td-accent-soft: color-mix(in oklab, var(--td-accent) 12%, var(--td-bg))`
}

/** The section a page belongs to ('' for pages outside every section, like a home page). */
/** The theme's own text, in English: what `config.labels` translates (#1671). */
export const LABELS = {
  skipToContent: 'Skip to content',
  openMenu: 'Open menu',
  closeMenu: 'Close the menu',
  menu: 'Menu',
  sections: 'Sections',
  main: 'Main',
  pages: 'Pages',
  moreLinks: 'More links',
  more: 'More',
  tabBar: 'Shortcuts',
  onThisPage: 'On this page',
  editPage: 'Edit this page on GitHub',
  lastUpdated: 'Last updated',
  previousAndNext: 'Previous and next',
  previous: 'Previous',
  next: 'Next',
  search: 'Search',
  searchDocs: 'Search the docs',
  searchResults: 'Results',
  noResults: 'No results for "{query}"',
  oneResult: '1 result',
  results: '{n} results',
  // the search dialog's own (#1984): recent searches, its buttons and the key hints in its footer
  recentSearches: 'Recent',
  removeRecent: 'Remove from recent searches',
  clearRecent: 'Clear recent searches',
  noRecent: 'Pages you open from here show up here.',
  noResultsHint: 'Try fewer words, or other ones.',
  clearSearch: 'Clear the search',
  cancel: 'Cancel',
  keySelect: 'to select',
  keyMove: 'to move',
  keyClose: 'to close',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Copy failed',
  copyCode: 'Copy code',
  copyCodeOf: 'Copy code: {label}',
  fullScreen: 'Full screen',
  fullScreenCode: 'Show the code full screen',
  fullScreenOf: 'Show {label} full screen',
  exitFullScreen: 'Exit full screen',
  // the bar at the bottom of a full-screen block: its length and keys
  oneLine: '1 line',
  lines: '{n} lines',
  exit: 'Exit',
  darkTheme: 'Dark theme',
  lightTheme: 'Light theme',
  // no longer said (#916·9: the toggle is named darkTheme, pressed when dark); kept so translations of them still type-check
  darkThemeSwitch: 'Dark theme (switch to light)',
  lightThemeSwitch: 'Light theme (switch to dark)',
  version: 'Version',
  versionOf: 'Version: {version}',
  allVersions: 'All versions',
  release: 'Release',
  latest: 'latest',
  // A lesson's own (#1727): its header and action bar
  leaveLesson: 'Leave the lesson',
  lessonOf: '{section} · Lesson {n} of {total}',
  steps: 'Steps',
  lessonActions: 'Lesson actions',
  back: 'Back',
  stepOf: 'Step {n} of {total}: {name}',
  check: 'Check',
  continue: 'Continue',
  nextLesson: 'Next lesson',
  finish: 'Finish',
  pickAnswer: 'Pick an answer',
  correct: 'Correct!',
  notQuite: 'Not quite',
  // A quiz, the learn path and the progress board (#1776): page content, each given labelsOf(config)
  showAnswer: 'Show the answer',
  answerShown: 'Answer: {answer}',
  quizPick: 'Pick an answer first.',
  quizRight: 'Correct.',
  quizWrong: 'Not quite. The answer is: {answer}.',
  quizAnswer: 'The answer is: {answer}.',
  rightAnswer: 'Right answer',
  yourPick: 'Your pick',
  learn: 'Learn',
  lessons: 'Lessons',
  lessonsDone: 'Lessons done',
  doneOf: '{done} of {total}',
  lessonDone: 'Done',
  minutes: '{n} min',
  yourProgress: 'Your progress',
  xpBadge: '{xp} XP · {n} badge',
  xpBadges: '{xp} XP · {n} badges',
  progressWaiting: 'Your progress is kept in this browser and shows here with JavaScript on.',
  progressBlocked: "This browser isn't keeping your progress (storage is blocked), so it lasts until you leave the page.",
  quizzesRight: 'Quizzes right',
  quizzesScore: '{percent}% ({right} of {answered})',
  quizzesNone: 'no quizzes answered yet',
  badges: 'Badges',
  earned: 'Earned',
  notYet: 'Not yet',
  upNext: 'up next',
  statusDone: 'done',
  notStarted: 'not started',
  resetProgress: 'Reset progress',
  resetConfirm: 'Click again to erase your progress',
}
export type LabelKey = keyof typeof LABELS
/**
 * Keys added after a release (the full-screen bar's, the search dialog's from #1984, the header's More and the tab
 * bar's from #1985): optional, so a translation typed as Labels before them still compiles; English fills in.
 */
type AddedLabel = 'exitFullScreen' | 'oneLine' | 'lines' | 'exit' | 'copyFailed'
  | 'recentSearches' | 'removeRecent' | 'clearRecent' | 'noRecent' | 'noResultsHint' | 'clearSearch' | 'cancel' | 'keySelect' | 'keyMove' | 'keyClose'
  | 'more' | 'tabBar'
export type Labels = Record<Exclude<LabelKey, AddedLabel>, string> & Partial<Record<AddedLabel, string>>
/** What the theme's text depends on: the site's language and its labels (a config, or the labels context). */
export type LabelsOf = Pick<ThemeConfig, 'lang' | 'labels'>

/** What a part passes its islands (#1671): only what's set, so an English site with no labels sends nothing more. */
export function labelsOf(config: LabelsOf): LabelsOf | undefined {
  return config.lang && !/^en(-|$)/i.test(config.lang) || config.labels ? { ...(config.lang !== undefined && { lang: config.lang }), ...(config.labels && { labels: config.labels }) } : undefined
}

/** A label in the site's language, else English; `{name}`s filled from values. */
export function say(of: LabelsOf | undefined, key: LabelKey, values: Record<string, string | number> = {}): string {
  return (of?.labels?.[key] ?? LABELS[key]).replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))
}

/**
 * `'en'` for the `lang` of the theme's English text on a site in another language (#1671), so screen readers read it as
 * English: with a key, only while the site hasn't translated that label. Nothing on an English site.
 * ponytail: badge titles and texts (progress.ts) stay English: they're the theme's own content, not labels.
 * ponytail: a site value inside an untranslated template ({section} of lessonOf, {name} of stepOf) is read as
 * English with it: a sentence isn't split into spans per language; translating the template (config.labels) fixes both.
 */
export function en(of: LabelsOf | undefined, key?: LabelKey): 'en' | undefined {
  if (key && of?.labels?.[key]) return undefined
  return of?.lang && !/^en(-|$)/i.test(of.lang) ? 'en' : undefined
}

/**
 * The `lang` for a label inside an element whose own label is `outer` (#1730 review): `'en'` while it's untranslated,
 * the site's language when it's translated but the element around it is marked English, else nothing (it inherits).
 */
export function enWithin(of: LabelsOf | undefined, key: LabelKey, outer: LabelKey): string | undefined {
  return en(of, key) ?? (en(of, outer) ? of!.lang : undefined)
}

export function sectionKey(sections: readonly Section[], path: string): string {
  // Not linked from any sidebar item: the section named by the page's first path segment (#1685), as VitePress does;
  // else the section of the closest item the page sits under, by whole segments (/errors/CL0003 under /errors, #2142)
  const under = (href: string) => href !== '/' && path.startsWith(href.replace(/\/$/, '') + '/')
  const parent = sections.flatMap((s) => flat(s).filter((i) => under(i.href)).map((i) => ({ key: s.key, length: i.href.length }))).sort((a, b) => b.length - a.length)[0]
  return (sections.find((s) => flat(s).some((i) => i.href === path)) ?? sections.find((s) => s.key === path.split('/')[1]))?.key ?? parent?.key ?? ''
}

/** Sidebar groups for the page's section (none outside the sections). */
export function groupsOf(sections: readonly Section[], path: string): readonly Group[] {
  return sections.find((s) => s.key === sectionKey(sections, path))?.groups ?? []
}

/** The current section's pages as one list, in sidebar order (nested groups too), when it's `flat` (#2168); else undefined. */
export function flatOf(sections: readonly Section[], path: string): Item[] | undefined {
  const section = sections.find((s) => s.key === sectionKey(sections, path))
  return section?.flat ? pagesIn(section.groups.flatMap((g) => g.items)) : undefined
}

/** "Guide › Templates" */
export function crumb(sections: readonly Section[], path: string): string {
  const section = sections.find((s) => s.key === sectionKey(sections, path))
  const group = section?.groups.find((g) => holds(g, path))
  if (!section || !group) return ''
  return group.title === section.title ? section.title : `${section.title} › ${group.title}` // once when they match (#1354)
}

/**
 * The crumb as links, for a BreadcrumbList (`breadcrumbs()` from `clarusjs/seo`): the section, its group (at the
 * group's first page: a group has no page of its own; left out when it's named as its section, as in the crumb, or
 * starts at the section's page), and
 * the page. One link per address, so the section's own page has none (a trail of one isn't one).
 */
export function trail(sections: readonly Section[], path: string, title: string): { name: string; href: string }[] {
  const section = sections.find((s) => s.key === sectionKey(sections, path))
  const group = section?.groups.find((g) => holds(g, path))
  if (!section || !group || path === section.href) return []
  const first = (g: Group): string => pagesIn(g.items)[0]?.href ?? ''
  const steps = [{ name: section.title, href: section.href }, ...(group.title === section.title || first(group) === section.href ? [] : [{ name: group.title, href: first(group) }]), { name: title, href: path }]
  const kept = steps.filter((step, i) => step.href && !steps.slice(i + 1).some((later) => later.href === step.href))
  return kept.length > 1 ? kept : []
}

/** Previous and next pages in sidebar order; an empty item (href '') when there is none. */
export function pager(sections: readonly Section[], path: string): { prev: Item; next: Item } {
  const section = sections.find((s) => s.key === sectionKey(sections, path))
  const items = section ? flat(section) : []
  const i = items.findIndex((item) => item.href === path)
  return i < 0 ? { prev: none, next: none } : { prev: items[i - 1] ?? none, next: items[i + 1] ?? none }
}

/**
 * A page as `themeDocs()` reads it (`import pages from 'virtual:theme-docs/pages'`): its route, source file under
 * src/pages, last commit time (unix seconds), sidebar entry, and `hidden` when it isn't in the sidebar.
 */
export type PageInfo = { href: string; title: string; file: string; group?: string; order?: number; badge?: string; xp?: number; minutes?: number; updated?: number; hidden?: boolean }

/**
 * The sections with their sidebar filled from the pages under `/<section key>/`: a page sits in its `group` (else the
 * section's title), sorted by `order`, then title. The config wins: its groups come first and its items replace pages
 * with the same href, so it can rename, reorder and add (non-page) entries. An empty section `href` means its first page.
 */
export function pagesNav(sections: readonly Section[], pages: readonly PageInfo[]): Section[] {
  return sections.map((section) => {
    // Copies to fill (the config's own lists stay as they are); `all` holds every group, nested ones too, by title.
    type Filling = { title: string; icon?: GroupIcon; collapsed?: boolean; items: (Item | Filling)[] }
    const all: Filling[] = []
    const copy = (g: Group): Filling => {
      const c: Filling = { ...g, items: g.items.map((i) => (isGroup(i) ? copy(i) : i)) }
      all.push(c)
      return c
    }
    const groups = section.groups.map(copy)
    const listed = new Set(groups.flatMap((g) => pagesIn(g.items).map((i) => i.href)))
    for (const page of pages) {
      const inSection = page.href === `/${section.key}` || page.href.startsWith(`/${section.key}/`)
      if (page.hidden || !inSection || listed.has(page.href)) continue
      const title = page.group ?? section.title
      let group = groups.find((g) => g.title === title) ?? all.find((g) => g.title === title)
      if (!group) {
        groups.push(group = { title, items: [] })
        all.push(group)
      }
      const item: Item = { title: page.title, href: page.href }
      if (page.order !== undefined) item.order = page.order
      if (page.badge) item.badge = page.badge
      if (page.xp) item.xp = page.xp
      if (page.minutes) item.minutes = page.minutes
      group.items.push(item)
    }
    // A nested group ranks as its first page (sorted innermost first: `all` lists a group after the groups inside it).
    const rank = (i: Item | Filling): number => (isGroup(i) ? (i.items[0] ? rank(i.items[0]) : Infinity) : i.order ?? Infinity)
    for (const g of all) g.items.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
    // New groups (after the config's) in the order of their first item.
    const added = groups.slice(section.groups.length).sort((a, b) => rank(a.items[0]!) - rank(b.items[0]!))
    const ordered = [...groups.slice(0, section.groups.length), ...added]
    return { ...section, href: section.href || pagesIn(ordered.flatMap((g) => g.items))[0]?.href || '', groups: ordered }
  })
}

/** "Edit this page" for a route (its source route, for dynamic pages): '' when there is none. */
export function editHref(config: ThemeConfig, route: string): string {
  if (typeof config.editLink === 'function') return config.editLink(route)
  const file = config.pages?.find((p) => p.href === route)?.file
  return config.editLink && file ? config.editLink.replace(':file', file) : ''
}

/** When the page last changed (its source route, for dynamic pages): `{ iso, text }`, or undefined without a date. */
export function updatedOf(config: ThemeConfig, route: string): { iso: string; text: string } | undefined {
  const seconds = config.pages?.find((p) => p.href === route)?.updated
  if (seconds === undefined) return undefined
  const date = new Date(seconds * 1000)
  const options = { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' } as const
  // In the site's language (#2035), as the label beside it; English when it has none, or a tag no locale supports
  // (a well-formed one, zz-ZZ, would otherwise fall back to the machine's own locale; a malformed one throws)
  let lang = 'en-US'
  try { if (config.lang && Intl.DateTimeFormat.supportedLocalesOf([config.lang]).length) lang = config.lang } catch {}
  const text = date.toLocaleDateString(lang, options)
  return { iso: date.toISOString(), text }
}

/** The lessons of the Learn section, in order (its items but the progress page). */
export function lessonsOf(config: ThemeConfig): Item[] {
  const section = config.sections.find((s) => s.key === config.learn?.section)
  return section ? flat(section).filter((i) => i.href !== config.learn?.progress) : []
}

/**
 * A lesson's place in its section (the config section that lists it; with `learn`, its lessons): where "leave" goes
 * (the section's href), the previous and next lessons, "Learn · Lesson 2 of 6", and its course (the title of the group
 * it is in). total 0, course '' outside every section.
 */
export function lessonOf(config: ThemeConfig, path: string): { leave: string; prev: string; next: string; label: string; total: number; course: string } {
  const section = config.sections.find((s) => s.key === sectionKey(config.sections, path))
  const all = section ? (section.key === config.learn?.section ? lessonsOf(config) : flat(section)) : []
  // A page in the section but not in its list (#1685) is no lesson: no number, previous or next
  const items = all.some((item) => item.href === path) ? all : []
  const i = items.findIndex((item) => item.href === path)
  return {
    // Learn lessons lead back to the progress page; other lessons to their section's own page, unless that is one
    // of its lessons (leaving would open a lesson): then home.
    leave: section && section.key === config.learn?.section ? config.learn.progress || '/'
      : section?.href && !items.some((item) => item.href === section.href) ? section.href : '/',
    prev: items[i - 1]?.href ?? '',
    next: items[i + 1]?.href ?? '',
    label: i < 0 ? '' : say(config, 'lessonOf', { section: section!.title, n: i + 1, total: items.length }),
    total: items.length,
    course: section?.groups.find((g) => holds(g, path))?.title ?? '',
  }
}

/**
 * The top-level sidebar group holding `path` (#1192), for "Part 2, Basics, page 3 of 6" wayfinding: its number in its
 * section and its title, and the page's number among the group's pages (nested groups' too) and their count, all from
 * 1. Undefined for a page in no group.
 * @see https://clarusjs.com/docs-sites/writing-a-theme
 */
export function groupOf(config: ThemeConfig, path: string): { group: number; title: string; page: number; pages: number } | undefined {
  for (const section of config.sections) {
    const i = section.groups.findIndex((g) => holds(g, path))
    if (i < 0) continue
    const pages = pagesIn(section.groups[i]!.items)
    return { group: i + 1, title: section.groups[i]!.title, page: pages.findIndex((p) => p.href === path) + 1, pages: pages.length }
  }
  return undefined
}

/** How a lesson places each step's code: beside the text (split) or in line with it (stacked), either way round. */
export type LessonLayout = 'split' | 'split-reverse' | 'stacked' | 'stacked-reverse'
const LESSON_LAYOUTS: readonly string[] = ['split', 'split-reverse', 'stacked', 'stacked-reverse']

/** A lesson's layout: its frontmatter's `lessonLayout` when valid, else the site's `learn.layout`, else 'split'. */
export function lessonLayoutOf(config: ThemeConfig, frontmatter?: Record<string, unknown>): LessonLayout {
  const own = frontmatter?.['lessonLayout']
  return typeof own === 'string' && LESSON_LAYOUTS.includes(own) ? (own as LessonLayout) : config.learn?.layout ?? 'split'
}
