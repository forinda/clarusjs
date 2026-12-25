---
title: "File upload"
group: "Form"
order: 13
description: "Pick or drop files: a list with image previews and remove buttons, checked by type, size and count."
---

# File upload

<p class="td-lead">Pick or drop files: a list with image previews and remove buttons, checked by type, size and count.</p>

<div class="demo-frame"><file-upload-demo /></div>

## When to use

<when-to-use name="file-upload" />

## Usage

It's `file-drop` from `@clarusjs/ui-primitives` with this look and its messages. A real `<input type="file">` sits behind the drop zone, so without JavaScript it still picks files and sends them with its form (`enctype="multipart/form-data"`). The island keeps that input's files equal to the list, so the form sends exactly what's shown, and `(change)` gives you the `File[]` after each change, to upload them yourself. Its icons fill the part's slots, so swapping one is a line: `@slot('icon')` (the drop zone's), `@slot('file')` (a listed file that isn't an image) and `@slot('remove')`.

<<< ../../registry/file-upload-demo.tscl

## Examples

### Images, with limits

`accept="image/*"`, `maxSize` (bytes) and `maxFiles`: a file that doesn't fit is refused, and an alert says why (the part's `(reject)` gives each refused file with its reason, `'type'`, `'size'` or `'count'`; the words are this component's).

<div class="demo-frame"><file-upload-images-demo /></div>

<<< ../../registry/file-upload-images-demo.tscl

### One file

`[multiple]="false"`: a new pick replaces the last.

<div class="demo-frame"><file-upload-single-demo /></div>

<<< ../../registry/file-upload-single-demo.tscl

## API

<component-api name="file-upload" />

## Keyboard

<key-table name="file-upload" />

## Source

Copy it into `src/components/ui/` as `file-upload.tscl`.

<source-flavor name="file-upload">

<<< ../../registry/file-upload.tscl

<<< ../../registry/file-upload.tw.tscl

<<< ../../registry/file-upload.tw.css

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `file-upload`, `file-drop-root`, `file-drop`, `file-label`, `file-hint`, `file-input`, `file-error`, `file-list`, `file-item`, `file-preview` (an image's own, else the file icon; its extension is `data-ext`), `file-name`, `file-size` and `file-remove`; state attributes `data-dragging` while files are dragged over it (on `file-upload`, and on `file-drop-root`), and on `file-drop-root` `data-disabled` and `data-invalid` (after a refusal).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="file-upload" />
