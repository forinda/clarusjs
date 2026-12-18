// The built site's server handler (dist/server/index.mjs), for a host that takes fetch handlers.
import type { NodePlatform } from 'clarusjs/node'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export type Site = {
  fetch(request: Request, platform?: unknown): Promise<Response>
  isServerPath(pathname: string): boolean
}
export type { NodePlatform }

export const builtSite = async (root: string): Promise<Site> => (await import(pathToFileURL(resolve(root, 'dist/server/index.mjs')).href)).default
