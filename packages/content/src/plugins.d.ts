// markdown-it plugins without published types (#914): each is a markdown-it plugin function.
declare module 'markdown-it-mark' {
  import type { PluginSimple } from 'markdown-it'
  const mark: PluginSimple
  export default mark
}
declare module 'markdown-it-deflist' {
  import type { PluginSimple } from 'markdown-it'
  const deflist: PluginSimple
  export default deflist
}
// @types/markdown-it-footnote lags @types/markdown-it 14.2 (attribute values as numbers), so this one is declared too.
declare module 'markdown-it-footnote' {
  import type { PluginSimple } from 'markdown-it'
  const footnote: PluginSimple
  export default footnote
}
