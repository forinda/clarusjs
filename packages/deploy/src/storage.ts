// @clarusjs/deploy/storage (#1812): the Files interface app.files has, and its types, for a store of your own (a bucket)
// that code written against cpanelStorage() can use unchanged. Types only: importing it runs nothing.
export type { Body, ByteRange, FileInfo, Files, ListPage } from './storage/files.ts'
