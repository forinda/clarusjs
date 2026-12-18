// @file-kind env
// The variables this plugin needs: checked at build, in dev and when the server starts, each error naming the
// variable and this plugin, never its value. Apps take it in with defineEnv({ extends: [__ID__Env] }) from
// '__NAME__/env', types included.
import { defineEnv, v } from 'clarusjs/env'

export default defineEnv({
  name: '__NAME__',
  server: { __ENV___GREETING: v.string().default('hello') },
})
