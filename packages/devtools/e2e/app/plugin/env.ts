// The e2e fixture plugin's env contract: one variable set by the test server, one left missing.
import { defineEnv, v } from 'clarusjs/env'
export default defineEnv({ name: 'clarusjs-fixture', server: { FIXTURE_URL: v.url().default('https://fixture.test'), FIXTURE_TOKEN: v.string() } })
