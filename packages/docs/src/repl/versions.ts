// Other clarusjs versions (#1391): every archived docs version (versions.json) has its own playground, which compiles
// with that version's compiler. Switching opens it with the component in the # (the share-link format every version reads).
import clarus from '../../../clarusjs/package.json' with { type: 'json' }
import archive from '../../versions.json' with { type: 'json' }

/** This version first (key ''), then the archived ones still served, newest first. */
export function versions(): { key: string; label: string }[] {
  const current = clarus.version.split('.').slice(0, 2).join('.')
  const archived = (archive.versions as { version: string; retired?: boolean }[]).filter((v) => !v.retired && v.version !== current)
  return [{ key: '', label: `v${current} (this one)` }, ...archived.map((v) => ({ key: v.version, label: `v${v.version}` }))]
}

/** That version's playground, under the site's `base`, with `hash` (the component). */
export function versionHref(base: string, version: string, hash: string): string {
  // One leading slash, whatever the address had: '//host/' would leave the site (a protocol-relative URL).
  return `${base.replace(/^\/+/, '/')}v${version}/repl/#${hash}`
}
