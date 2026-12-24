// #914: what Copy takes from a terminal session (a console block): the commands, without prompts or output.
import { expect, test } from 'vitest'
import { commandsOf } from '../src/console.ts'

test('the commands, without the "$ " prompts or the output', () => {
  expect(commandsOf('$ pnpm create clarusjs my-docs\nCreated my-docs\n$ pnpm dev\n  ready')).toBe('pnpm create clarusjs my-docs\npnpm dev')
})

test('#914 review: a command continued on the next line (a trailing \\) keeps that line, without its "> " prompt', () => {
  expect(commandsOf('$ echo hello \\\n> world\nhello world')).toBe('echo hello \\\nworld')
  expect(commandsOf('$ a \\\n  --b \\\n> --c\nout\n$ d')).toBe('a \\\n  --b \\\n--c\nd')
})

test('no "$ " line: the block as it is', () => {
  expect(commandsOf('npm i\n')).toBe('npm i\n')
})
