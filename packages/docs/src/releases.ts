// Release notes for the docs site, read from the package's CHANGELOG (written by changesets) at build time.
import changelog from '../../clarusjs/CHANGELOG.md?raw'

export type Change = { pr: string; url: string; text: string }
export type Release = { version: string; groups: { title: string; changes: Change[] }[] }

function parse(md: string): Release[] {
  return md.split(/^## /m).slice(1).map((block) => {
    const [version = '', ...rest] = block.split('\n')
    const groups = rest.join('\n').split(/^### /m).slice(1).map((g) => {
      const [title = '', ...lines] = g.split('\n')
      const changes = lines.join('\n').split(/^- /m).slice(1).map((item) => {
        const pr = /^\[#(\d+)\]\(([^)]+)\)/.exec(item)
        // "[#76](…) [`sha`](…) Thanks [@who](…)! - text": keep the text after the attribution.
        const text = item.replace(/^[\s\S]*?! - /, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
        return { pr: pr ? `#${pr[1]}` : '', url: pr ? pr[2]! : '', text }
      })
      return { title: title.trim(), changes }
    })
    return { version: version.trim(), groups }
  })
}

export const releases: Release[] = parse(changelog)

export function release(version: string): Release {
  return releases.find((r) => r.version === version) ?? { version, groups: [] }
}

/** A release page's meta description: its first highlight as plain text, at most 160 characters (#852). */
export function summary(r: { readonly version: string; readonly groups: readonly { readonly changes: readonly { readonly text: string }[] }[] }): string {
  const first = r.groups[0]?.changes[0]?.text
  if (!first) return `What changed in clarusjs ${r.version}.`
  const plain = first.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, '').replace(/\s+/g, ' ').trim()
  if (plain.length <= 160) return plain
  const sentence = /^.+?[.!?](?= )/.exec(plain)?.[0]
  if (sentence && sentence.length <= 160) return sentence
  return plain.slice(0, 159).replace(/\s+\S*$/, '') + '…'
}
