---
'@clarusjs/editor': patch
---

Typed commands (#2074): `editor.commands.bold()` runs an extension's command, `editor.chain().focus().bold().italic().run()` runs several as one transaction (all or none), and `editor.can()` asks whether a command or a chain could run without changing anything. `isActive()` is `active()` under the usual name, and `getAttributes(name)` gives a mark's or node's attributes at the selection. The commands are typed from the extensions given: `defineExtension()` keeps each command's name and arguments, and `createEditor()` and `createEditorCore()` infer them from the list. `run(name, ...args)` and `can(name, ...args)` stay. `composerExtensions()` and `richTextExtensions()` still return `Extension[]`, so lists built from them keep accepting any command name.
