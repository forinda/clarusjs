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
