// The variables clarusjs-notes needs: NOTES_LIMIT, how many notes the store keeps (default 50). Apps take it in with
// defineEnv({ extends: [notesEnv] }) from 'clarusjs-notes/env', and read env.server.NOTES_LIMIT as a number.
import { defineEnv, v } from 'clarusjs/env'

export default defineEnv({
  name: 'clarusjs-notes',
  server: { NOTES_LIMIT: v.number().default(50) },
})
