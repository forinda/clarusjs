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
  /** The rule it breaks, as `CL` and four digits (#2076); set on every error clarusjs throws once its area has codes. */
  code?: string

  constructor(text: string, file: string, source: string, offset: number, code?: string) {
    const before = source.slice(0, offset)
    const line = before.split('\n').length
    const column = offset - (before.lastIndexOf('\n') + 1) + 1
    super(`${file}:${line}:${column} ${text}`)
    this.name = 'ClarusError'
    this.file = file
    this.line = line
    this.column = column
    if (code) this.code = code
  }
}
