// #879 P9: folding for the template's own blocks (@if, @else, @for, @empty, @await, @then, @slot) and {{-- --}}
// comments; the HTML service folds the tags, <script> and <style> included.
import { expect, test } from 'vitest'
import { foldingRanges } from '../src/blank.ts'

test('each block folds from its opening line to the line before its brace; a comment folds whole', () => {
  const text = [
    '{{-- a long', //            0
    '     comment --}}', //      1
    '@if (a) {', //              2
    '  <p>a</p>', //             3
    '} @else {', //              4
    '  @for (x of xs; track x) {', // 5
    '    <i>{{ x }}</i>', //     6
    '  } @empty {', //           7
    '    <i>none</i>', //        8
    '  }', //                    9
    '}', //                      10
    '<p>@if (b) { one line }</p>', // 11
    '',
  ].join('\n')
  expect(foldingRanges(text)).toEqual([
    { startLine: 0, endLine: 1, kind: 'comment' },
    { startLine: 2, endLine: 3 },
    { startLine: 5, endLine: 6 },
    { startLine: 7, endLine: 8 },
    { startLine: 4, endLine: 9 },
  ])
})

test('#1669 review: @else with its if on the next line is one branch (the compiler allows the whitespace)', () => {
  const text = [
    '@for (x of xs; track x) {', // 0
    '  @if (a) {', //               1
    '    <p>a</p>', //              2
    '  }', //                       3
    '  @else', //                   4
    '    if (b) {', //              5
    '      <p>b</p>', //            6
    '    }', //                     7
    '}', //                         8
    '',
  ].join('\n')
  expect(foldingRanges(text)).toEqual([
    { startLine: 1, endLine: 2 },
    { startLine: 4, endLine: 6 },
    { startLine: 0, endLine: 7 },
  ])
})
