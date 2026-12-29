// #1797 review, #1984: keys added after a release don't break a translation typed as Labels before them (pnpm typecheck).
import { expect, test } from 'vitest'
import { LABELS, type Labels } from '../src/nav.ts'

test('a full translation typed as Labels, without the full-screen bar\'s keys, still compiles; English fills those in', () => {
  const { exitFullScreen: _a, oneLine: _b, lines: _c, exit: _d, copyFailed: _e, ...before } = LABELS
  const old: Labels = before
  expect(old.copy).toBe('Copy')
})

// The keys Labels requires are exactly those a 0.19.0 translation had to give: a key added since is optional (listed in
// AddedLabel), or a translation typed as Labels stops compiling. A missing or extra key here is a type error.
type RequiredKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? never : K }[keyof T]
test('every label added after 0.19.0 is optional in Labels', () => {
  const required: Record<RequiredKeys<Labels>, true> = {
    skipToContent: true, openMenu: true, closeMenu: true, menu: true, sections: true, main: true,
    pages: true, moreLinks: true, onThisPage: true, editPage: true, lastUpdated: true, previousAndNext: true,
    previous: true, next: true, search: true, searchDocs: true, searchResults: true, noResults: true,
    oneResult: true, results: true, copy: true, copied: true, copyCode: true, copyCodeOf: true,
    fullScreen: true, fullScreenCode: true, fullScreenOf: true, darkTheme: true, lightTheme: true, darkThemeSwitch: true,
    lightThemeSwitch: true, version: true, versionOf: true, allVersions: true, release: true, latest: true,
    leaveLesson: true, lessonOf: true, steps: true, lessonActions: true, back: true, stepOf: true,
    check: true, continue: true, nextLesson: true, finish: true, pickAnswer: true, correct: true,
    notQuite: true, showAnswer: true, answerShown: true, quizPick: true, quizRight: true, quizWrong: true,
    quizAnswer: true, rightAnswer: true, yourPick: true, learn: true, lessons: true, lessonsDone: true,
    doneOf: true, lessonDone: true, minutes: true, yourProgress: true, xpBadge: true, xpBadges: true,
    progressWaiting: true, progressBlocked: true, quizzesRight: true, quizzesScore: true, quizzesNone: true, badges: true,
    earned: true, notYet: true, upNext: true, statusDone: true, notStarted: true, resetProgress: true,
    resetConfirm: true,
  }
  expect(Object.keys(required)).toHaveLength(79)
})
