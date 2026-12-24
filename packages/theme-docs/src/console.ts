/**
 * What Copy takes from a terminal session (a console or shell-session block, #914): its commands, without the "$ "
 * prompts and the output, which a paste would run. A command continued with a trailing backslash keeps its next
 * lines, without their "> " prompts. A block with no "$ " line is copied as it is.
 */
export function commandsOf(code: string): string {
  const commands: string[] = []
  let continued = false
  for (const line of code.split('\n')) {
    if (continued) commands.push(line.replace(/^> /, ''))
    else if (line.startsWith('$ ')) commands.push(line.slice(2))
    else continue
    continued = /\\$/.test(line)
  }
  return commands.length ? commands.join('\n') : code
}
