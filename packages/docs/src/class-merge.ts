// The class merger (classMerge, #825 P6): a tone class a page passes (tone-plain, tone-accent, tone-warn) replaces
// the component's own, as tailwind-merge does for a utility group. Runs on the server only.
const TONE = /^tone-(plain|accent|warn)$/
export default (own: string, passed: string): string => {
  const list = passed.split(' ')
  const replaced = list.some((c) => TONE.test(c))
  return [...own.split(' ').filter((c) => !(replaced && TONE.test(c))), ...list].join(' ')
}
