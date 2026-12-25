---
title: "File drop"
group: "Components"
order: 15
description: "A real file input behind its label, the drop zone: it picks and sends files without JavaScript; the island adds dropping, a list with previews, and the checks."
---

# File drop

<p class="td-lead">A drop zone that's a real <code>&lt;input type="file"&gt;</code> behind its label, so it picks files and sends them with its form before any JavaScript. The island adds dropping, the list of files with a remove button each, and the checks.</p>

**Styled:** [File drop on ui.clarusjs.com](https://ui.clarusjs.com/components/file-upload), ready to copy, in plain CSS or Tailwind.

<part-file-drop />

```tscl
@import uiFileDrop from '@clarusjs/ui-primitives/file-drop.tscl'

<ui-file-drop id="docs" name="docs" accept="image/*,.pdf" [maxSize]="5_000_000" [maxFiles]="3" [(files)]="files" (reject)="show($event)" />
```

- **`[(files)]`** binds the list; the input always holds exactly the listed files, so a form sends what's shown. **`name`** is the form field.
- **Checks:** **`accept`** (as the input's: `"image/*,.pdf"`), **`maxSize`** in bytes and **`maxFiles`** (0 for no limit). **`(reject)`** sends each refused file with its `reason`: `'type'`, `'size'` or `'count'`. Check again on the server: see [Uploads](/guide/uploads).
- **`label`** and **`hint`** (a string, or a line each) fill the zone; slots `icon`, `prompt`, `file` and `remove` replace their parts. Images get a preview in the list.
- **Keyboard:** the input is the way in: Tab reaches it, Enter or Space browses. Each listed file's remove button is a button.
- To send files with progress, pass them to [`upload()`](/reference/fetch#upload).

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
