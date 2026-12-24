// The variables cpanelStorage() reads (#1799), checked at build, in dev and when the server starts.
import { defineEnv, v } from 'clarusjs/env'

export default defineEnv({
  name: '@clarusjs/deploy/cpanel (cpanelStorage)',
  server: {
    /** The uploads folder. Default: ~/public_html/uploads where ~/public_html exists (cPanel), else ./.uploads. */
    UPLOADS_DIR: v.string().optional(),
    /** Where the folder is served from: /uploads, or a media subdomain's address. */
    UPLOADS_URL: v.string().default('/uploads'),
    /** The largest file put() takes, in bytes. */
    UPLOADS_MAX: v.number().optional(),
  },
})
