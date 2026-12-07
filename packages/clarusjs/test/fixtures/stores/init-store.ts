// A store module that sets its value when it first loads: that value is everyone's, whichever request loads it.
import { state } from '../../../src/runtime/signals.ts'
export const theme = state('light')
theme.set('dark')
