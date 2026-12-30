/**
 * A compile error pointing at a place in a .tscl file. Message format: `file:line:column text` (1-based), with the
 * parts as `file`, `line` and `column`. `compile()` and `parse()` throw it; `compile()`'s warnings are ones too.
 * `code` names the rule it breaks (`CL0004`), explained by `clarusjs explain CL0004` and at
 * https://clarusjs.com/errors/CL0004; it's stable across versions, where the message's wording isn't.
 * @example
 * ```ts
 * try {
 *   compile(source, { file, target: 'server' })
 * } catch (err) {
 *   if (err instanceof ClarusError) report(err.file, err.line, err.column, err.message)
 *   else throw err
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#claruserror
 */
export class ClarusError extends Error {
  file: string
  line: number
  column: number
  /** The rule it breaks, as `CL` and four digits (#2076): set on every error and warning the compiler reports. */
  code?: string
  /** Another place in the file the error is about (#2076), such as where a name was first declared, with a label. */
  related?: { file: string; line: number; column: number; label: string }[]
  /** Edits to the source that certainly fix it (#2076), as a lint finding's fix: offsets into the source. */
  fix?: { start: number; end: number; text: string }[]

  constructor(text: string, file: string, source: string, offset: number, code?: string, more?: { related?: { at: number; label: string }[]; fix?: { start: number; end: number; text: string }[] }) {
    const { line, column } = place(source, offset)
    super(`${file}:${line}:${column} ${text}`)
    this.name = 'ClarusError'
    this.file = file
    this.line = line
    this.column = column
    if (code) this.code = code
    if (more?.related?.length) this.related = more.related.map(({ at, label }) => ({ file, ...place(source, at), label }))
    if (more?.fix?.length) this.fix = more.fix
  }
}

/** An offset's 1-based line and column. */
function place(source: string, offset: number): { line: number; column: number } {
  const before = source.slice(0, offset)
  return { line: before.split('\n').length, column: offset - (before.lastIndexOf('\n') + 1) + 1 }
}
