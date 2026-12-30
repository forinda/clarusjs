// #2076: the guidance agents read (AGENTS.md section, SKILL.md) gives the loop: check, look a code up, fix, check again.
import { expect, test } from 'vitest'
import { guidance } from '../src/agents.ts'
import { skill } from '../src/skill.ts'

test('the guidance says a diagnostic code is explained, by the CLI and by the MCP tool', () => {
  for (const text of [guidance(), skill()]) {
    expect(text).toContain('npx clarusjs explain CL0004')
    expect(text).toMatch(/the MCP server's `explain` tool with that code/)
    expect(text).toMatch(/run check again/i)
  }
})
