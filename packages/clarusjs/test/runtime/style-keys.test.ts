// #1994: a style object's keys are checked like its values: one that isn't a property name is dropped.
import { expect, test } from 'vitest'
import { attrValue, styleValue } from '../../src/runtime/attrs.ts'

test('#1994 a style object key that isn\'t a property name or custom property is dropped', () => {
  expect(styleValue({ '--accent; background-image: url(https://evil.example/t); --x': 'red', color: 'blue' })).toBe('color: blue;')
  expect(attrValue('style', { '--a;position:fixed;inset:0;z-index:9;--b': '1' }) || '').toBe('') // nothing left: no attribute
  // what keys are: camelCase, kebab-case, custom properties, vendor prefixes
  expect(styleValue({ fontSize: '2em', 'font-weight': 700, '--brand-1': 'red', '--_x': 1, WebkitLineClamp: 2, '-moz-appearance': 'none' }))
    .toBe('font-size: 2em; font-weight: 700; --brand-1: red; --_x: 1; -webkit-line-clamp: 2; -moz-appearance: none;')
})

test('#1994 review: a custom property named beyond ASCII (--café, --主题) is kept', () => {
  expect(styleValue({ '--café': 'red', '--主题': 'blue', '--a b': 'x', '--a;b': 'y' })).toBe('--café: red; --主题: blue;')
})
