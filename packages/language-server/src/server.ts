// The clarusjs language server: Volar's server with the .tscl language plugin, the clarusjs service plugin, and the
// HTML, CSS and Emmet services, over one project index per workspace folder.
import { readFileSync } from 'node:fs'
import { createConnection, createServer, createSimpleProject, FileOperationPatternKind, WillRenameFilesRequest, type InitializeParams } from '@volar/language-server/node.js'
import { create as createCssService } from 'volar-service-css'
import { create as createEmmetService } from 'volar-service-emmet'
import { create as createHtmlService } from 'volar-service-html'
import { URI } from 'vscode-uri'
import { bindingsProvider } from './bindings.ts'
import { loadCompiler, type Compiler } from './compiler.ts'
import { loadFormatter } from './format.ts'
import { createTsclCompletionPlugin, createTsclServicePlugin } from './plugin/index.ts'
import { projectRoots, pickProject, Project } from './project.ts'
import { fileRenameEdits, movedFiles } from './references.ts'
import { tsclLanguagePlugin } from './virtual-code.ts'
import { sep } from 'node:path'

/** `initializationOptions`: whether the editor trusts the workspace (so the project's own clarusjs may load). */
/** `tsMapper`: the editor runs TypeScript 7 with clarusjs's content mapper on .tscl files (#879·3). */
export type ServerOptions = { trusted?: boolean; tsMapper?: boolean }

export function startServer(): void {
  const connection = createConnection()
  const server = createServer(connection)
  const projects: Project[] = []
  let initParams: InitializeParams | undefined
  let loose: Project | undefined // files outside every workspace folder (or with none open)
  let trusted = false
  let tsMapper = false
  let folders: string[] = []
  let watchFolders = false // the editor sends folder changes (asking for them otherwise throws, ending the server)
  const log = (message: string) => connection.console.info(message)
  const outside = new Map<string, Project>() // files outside every folder, by their own app (#2064)
  const projectFor = (path: string) => pickProject(projects, path, loose!, outside)
  // Every project with files in it, the outside apps' too: references, prop renames and config changes reach them (#2064 review)
  const everyProject = () => [...projects, ...outside.values()]
  /**
   * Index a workspace folder (after `initialize` answers: a big one mustn't hold the editor up). `mayTrust`: the
   * folder was open when the editor told us it trusts the workspace; one added later wasn't part of that, so it gets
   * the bundled compiler (the trust check runs again when the editor restarts the server).
   */
  const addFolder = async (root: string, mayTrust: boolean) => {
    // A monorepo's apps are projects of their own (#879·2), each with its own clarusjs and formatter.
    for (const { dir, apps } of projectRoots(root)) {
      if (projects.some((p) => p.root === dir)) continue // opened as a folder of its own too
      // Tools hoisted to the folder count (#879·2 review).
      const project = new Project(dir, await loadCompiler(dir, trusted && mayTrust, log, root), apps)
      project.format = await loadFormatter(dir, trusted && mayTrust, log, root)
      project.mapperServing = tsMapper
      projects.push(project)
      await project.load()
    }
  }

  connection.listen()
  connection.onInitialize(async (params) => {
    initParams = params
    trusted = (params.initializationOptions as ServerOptions | undefined)?.trusted === true
    tsMapper = (params.initializationOptions as ServerOptions | undefined)?.tsMapper === true
    watchFolders = params.capabilities.workspace?.workspaceFolders === true
    folders = params.workspaceFolders?.map((f) => URI.parse(f.uri).fsPath) ?? (params.rootUri ? [URI.parse(params.rootUri).fsPath] : [])
    const compiler: Compiler = await loadCompiler(folders[0] ?? process.cwd(), trusted && folders.length > 0, () => {})
    loose = new Project(process.cwd(), compiler)
    loose.mapperServing = tsMapper
    // clarusjs first: where one answer wins (hover, rename), a component tag is ours, not the HTML service's.
    const result = await server.initialize(params, createSimpleProject([tsclLanguagePlugin]), [
      createTsclServicePlugin(projectFor, everyProject),
      createTsclCompletionPlugin(projectFor),
      // The binding forms of HTML attributes ([disabled], (click), [(value)]) as extra HTML data.
      createHtmlService({ getCustomData: () => [bindingsProvider()] }),
      createCssService(),
      createEmmetService(),
    ])
    result.capabilities.workspace = { ...result.capabilities.workspace, workspaceFolders: { supported: true, changeNotifications: true } }
    return result
  })
  connection.onInitialized(async () => {
    server.initialized()
    void server.fileWatcher.watchFiles(['**/*.tscl', '**/src/pages/**/*.md', '**/tsconfig.json', '**/jsconfig.json', '**/.clarusjs/components.json', '**/package.json'])
    // Volar asks to hear of moves of the files it watches; a folder's move is asked for here (#2062)
    const ops = initParams?.capabilities.workspace?.fileOperations
    if (ops?.dynamicRegistration && ops.willRename) void connection.client.register(WillRenameFilesRequest.type, { filters: [{ pattern: { glob: '**/*', matches: FileOperationPatternKind.folder } }] })
    for (const root of folders) await addFolder(root, true)
    await server.languageFeatures.requestRefresh(false)
    // Folders added later are indexed too; removed ones dropped.
    if (watchFolders) connection.workspace.onDidChangeWorkspaceFolders(async ({ added, removed }) => {
      for (const f of removed) {
        const root = URI.parse(f.uri).fsPath
        // and its apps (#879·2), unless another open folder holds them
        const others = folders.filter((x) => x !== root)
        for (let i = projects.length - 1; i >= 0; i--) {
          const p = projects[i]!.root
          if ((p === root || p.startsWith(root + sep)) && !others.some((o) => p === o || p.startsWith(o + sep))) projects.splice(i, 1)
        }
        folders = others
      }
      for (const f of added) { folders.push(URI.parse(f.uri).fsPath); await addFolder(URI.parse(f.uri).fsPath, false) }
      await server.languageFeatures.requestRefresh(false)
    })
  })
  server.fileWatcher.onDidChangeWatchedFiles(({ changes }) => {
    for (const change of changes) {
      const path = URI.parse(change.uri).fsPath
      // A package.json too: before components.json is written, an app's names come from its dependencies (#879·5 review).
      if (path.endsWith('tsconfig.json') || path.endsWith('jsconfig.json') || /[\\/]\.clarusjs[\\/]components\.json$/.test(path) || /[\\/]package\.json$/.test(path)) { for (const p of everyProject()) p.forgetConfig(); continue }
      if (change.type === 3) projectFor(path).remove(path) // deleted
      else {
        // An open buffer is what counts (its unsaved edits); disk only for closed files.
        const open = server.documents.get(URI.file(path))
        try { projectFor(path).update(path, open ? open.getText() : readFileSync(path, 'utf8')) } catch {}
      }
    }
  })
  // An open buffer counts from the moment it changes, not only when it's saved.
  server.documents.onDidChangeContent(({ document }) => {
    if (!document.uri.endsWith('.tscl')) return
    const path = URI.parse(document.uri).fsPath
    projectFor(path)?.update(path, document.getText())
  })
  // A buffer closed without saving: back to the file on disk, so later edits are built from what's really there.
  server.documents.onDidClose(({ document }) => {
    if (!document.uri.endsWith('.tscl')) return
    const path = URI.parse(document.uri).fsPath
    projectFor(path)?.restore(path)
  })
  // Several files moved at once (a multi-select drag): one edit set from all their final places, across every workspace
  // project. (No plugin declares file-rename edits, so Volar registers no handler of its own to replace this one.)
  connection.workspace.onWillRenameFiles(({ files }) => {
    const all = [...everyProject(), loose!]
    // Folders and Markdown pages too (#2062): each file a folder holds moves with it
    const renames = movedFiles(all, files.map((f) => [URI.parse(f.oldUri).fsPath, URI.parse(f.newUri).fsPath] as [string, string]))
    if (!renames.length) return null
    // (The connection's LSP types are an older copy of the same WorkspaceEdit shape.)
    return fileRenameEdits(all, renames) as never
  })
  connection.onShutdown(() => server.shutdown())
}
