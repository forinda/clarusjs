// The clarusjs service plugin, on the root .tscl document: the compiler's diagnostics (completion, hover, definition,
// references, renames and tokens join it in later stories). The HTML and CSS views are Volar's services'.
import type { LanguageServiceContext, LanguageServicePlugin } from '@volar/language-service'
import { URI } from 'vscode-uri'
import type { Project } from '../project.ts'
import { completions, definition, hover } from '../components.ts'
import { foldingRanges } from '../blank.ts'
import { offsetAt, positionAt } from '../positions.ts'
import { propAt, propRenameEdits } from '../props.ts'
import { references, renameEdits, renameRange } from '../references.ts'
import { TOKEN_TYPES, tokensOf } from '../tokens.ts'
import { diagnosticsFor, quickFixes } from './diagnostics.ts'

/** The .tscl file a (possibly embedded) document belongs to. */
export function sourceUri(context: LanguageServiceContext, uri: string): string {
  return context.decodeEmbeddedDocumentUri?.(URI.parse(uri))?.[0].toString() ?? uri
}

export function createTsclServicePlugin(projectFor: (path: string) => Project, allProjects: () => Project[] = () => []): LanguageServicePlugin {
  return {
    name: 'clarusjs',
    capabilities: {
      // Only what compile() sees in one file: other files' changes don't change these.
      diagnosticProvider: { interFileDependencies: false, workspaceDiagnostics: false },
      hoverProvider: true,
      definitionProvider: true,
      semanticTokensProvider: { legend: { tokenTypes: [...TOKEN_TYPES], tokenModifiers: [] } },
      referencesProvider: true,
      renameProvider: { prepareProvider: true },
      documentFormattingProvider: true,
      codeActionProvider: { codeActionKinds: ['quickfix'] },
      foldingRangeProvider: true,
    },
    create(context) {
      /** The .tscl document's path, project and text (the project synced to the buffer), or nothing for others. */
      const open = (document: { uri: string; languageId: string; getText(): string }) => {
        if (document.languageId !== 'tscl') return undefined
        const path = URI.parse(sourceUri(context, document.uri)).fsPath
        const text = document.getText()
        const project = projectFor(path)
        project.update(path, text)
        return { path, text, project }
      }
      return {
        // The whole file through the project's Prettier (see format.ts); nothing while it can't be formatted.
        async provideDocumentFormattingEdits(document) {
          const doc = open(document)
          if (!doc?.project.format) return undefined
          let out: string
          try { out = await doc.project.format(doc.text, doc.path) } catch { return undefined }
          return out === doc.text ? [] : [{ range: { start: document.positionAt(0), end: document.positionAt(doc.text.length) }, newText: out }]
        },
        // A lint finding's fix (one-root wraps the top level in <fragment>, …) as a quick fix.
        provideCodeActions(document, range) {
          const doc = open(document)
          return doc && quickFixes(doc.project, doc.path, doc.text, range)
        },
        // @if, @for, @await, @slot blocks and {{-- --}} comments (#879); the HTML service folds the tags
        provideFoldingRanges(document) {
          return document.languageId === 'tscl' ? foldingRanges(document.getText()) : undefined
        },
        provideDiagnostics(document) {
          const doc = open(document)
          return doc && diagnosticsFor(doc.project, doc.path, doc.text)
        },
        provideHover(document, position) {
          const doc = open(document)
          return doc && hover(doc.project, doc.path, doc.text, offsetAt(doc.text, position))
        },
        provideDefinition(document, position) {
          const doc = open(document)
          return doc && definition(doc.project, doc.path, doc.text, offsetAt(doc.text, position))
        },
        provideReferences(document, position) {
          const doc = open(document)
          return doc && references(doc.project, doc.path, doc.text, offsetAt(doc.text, position), [doc.project, ...allProjects()])
        },
        provideRenameRange(document, position) {
          const doc = open(document)
          if (!doc) return undefined
          const offset = offsetAt(doc.text, position)
          // A component's import name or tag, else a prop (#878): its name under the cursor
          const prop = renameRange(doc.project, doc.path, doc.text, offset) ? undefined : propAt(doc.project, doc.path, doc.text, offset)
          return prop ? { start: positionAt(doc.text, prop.at), end: positionAt(doc.text, prop.at + prop.name.length) } : renameRange(doc.project, doc.path, doc.text, offset)
        },
        provideRenameEdits(document, position, newName) {
          const doc = open(document)
          if (!doc) return undefined
          const offset = offsetAt(doc.text, position)
          const edits = renameEdits(doc.project, doc.path, doc.text, offset, newName)
          if (edits) return edits
          const prop = propAt(doc.project, doc.path, doc.text, offset)
          return prop && propRenameEdits([doc.project, ...allProjects().filter((p) => p !== doc.project)], prop, newName, { path: doc.path, text: doc.text })
        },
        provideDocumentSemanticTokens(document, range, legend) {
          const doc = open(document)
          if (!doc) return undefined
          const components = new Set(doc.project.importsOf(doc.path).map((i) => i.name))
          return tokensOf(doc.text, components)
            .filter((t) => t.line >= range.start.line && t.line <= range.end.line)
            .map((t) => [t.line, t.character, t.length, legend.tokenTypes.indexOf(TOKEN_TYPES[t.type]!), 0])
        },
      }
    },
  }
}

/**
 * Completion (component tags and their props, directives, icons, import paths) as an additional plugin (#878 P2,
 * #879·1). Volar keeps one document's items: the embedded HTML view answers a tag name first, and a plugin on the
 * .tscl itself was dropped. An additional plugin's items join the HTML service's, so this one answers on the HTML view
 * too, from the source's text (the view keeps every offset).
 */
export function createTsclCompletionPlugin(projectFor: (path: string) => Project): LanguageServicePlugin {
  return {
    name: 'clarusjs-completion',
    capabilities: { completionProvider: { triggerCharacters: ['@', '<', ' ', '[', '(', "'", '"', '/'] } },
    create(context) {
      return {
        isAdditionalCompletion: true,
        provideCompletionItems(document, position) {
          const embedded = context.decodeEmbeddedDocumentUri?.(URI.parse(document.uri))
          if (embedded ? embedded[1] !== 'html' && embedded[1] !== 'root' : document.languageId !== 'tscl') return undefined
          const source = embedded?.[0] ?? URI.parse(document.uri)
          const script = embedded && context.language.scripts.get(source)
          const snapshot = script && script.snapshot
          const text = snapshot ? snapshot.getText(0, snapshot.getLength()) : embedded ? undefined : document.getText()
          if (text === undefined || (embedded && script?.languageId !== 'tscl')) return undefined
          const offset = offsetAt(text, position)
          // The .tscl's own view answers only where the HTML view doesn't reach (template syntax it blanks: import
          // paths, block keywords), so an offset both views map isn't answered twice (#1884 review).
          if (embedded?.[1] === 'root') {
            const html = script?.generated?.embeddedCodes.get('html')
            if (html?.mappings.some((m) => m.sourceOffsets[0] <= offset && offset <= m.sourceOffsets[0] + m.lengths[0])) return undefined
          }
          const path = source.fsPath
          const project = projectFor(path)
          project.update(path, text)
          return completions(project, path, text, offset)
        },
      }
    },
  }
}
