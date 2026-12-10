---
'clarusjs': patch
'@clarusjs/prettier-plugin': patch
---

A directive may end with a semicolon, as the same line of TypeScript would: `@import card from './card.tscl';`, `@input title: string = '';`, `@model value: string;`, `@extends button;` and `@layout none;` were "unknown or malformed directive" errors. A `;` inside a string or a default stays part of it. The formatter keeps the semicolons as written, and now keeps a blank line between groups of directives (it used to join them all), so imports, inputs and types can stay apart.
