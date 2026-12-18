// The app's env contract: the plugin's (NOTES_LIMIT, a number) taken in, types included.
import { defineEnv } from 'clarusjs/env'
import notesEnv from 'clarusjs-notes/env'

export const env = defineEnv({ extends: [notesEnv] })
