// What cpanelStorage() provides (#1799): app.files, the uploads folder as storage. Made on first read: the folder and
// its .htaccess are created then, so a site that never reads app.files never touches the disk.
// Apache serving ~/public_html/uploads itself is checked in a stand-in (scripts/cpanel-smoke.sh: Apache and Passenger,
// cPanel's layout). TODO(#1799 D3): confirm it on a real account too (a cPanel trial on a VPS with a public IP; cPanel
// can't run in Docker) and under LiteSpeed; until then the deploy guide's app.files.respond() route covers it.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import type { ServerMakers } from 'clarusjs/server'
import { diskStorage, type Files } from '../storage/disk.ts'
import { prepareUploads } from '../storage/htaccess.ts'

/** The uploads folder: UPLOADS_DIR, else ~/public_html/uploads on a cPanel account (it has ~/public_html), else ./.uploads. */
export function uploadsDir(dir: string | undefined, home = homedir(), cwd = process.cwd()): string {
  if (dir) return resolve(cwd, dir)
  return existsSync(resolve(home, 'public_html')) ? resolve(home, 'public_html/uploads') : resolve(cwd, '.uploads')
}

export default {
  files: ({ env }) => {
    const root = uploadsDir(env.UPLOADS_DIR as string | undefined)
    prepareUploads(root)
    return diskStorage({ root, baseUrl: env.UPLOADS_URL as string, maxBytes: env.UPLOADS_MAX as number | undefined })
  },
} satisfies ServerMakers

declare module 'clarusjs/server' {
  interface App { files: Files }
}
