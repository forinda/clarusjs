import type { Plugin } from 'vite'

/** Lists the packages a build bundled, as JSON beside the bundle (#897·6). `root`: the folder of the package being built. */
export function bundledDeps(options: { fileName: string; root?: string }): Plugin
