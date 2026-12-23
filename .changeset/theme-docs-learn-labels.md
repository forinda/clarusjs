---
'@clarusjs/theme-docs': minor
---

The quiz, the learn path and the progress board take the site's labels (#1776): each has a `labels` prop (`labelsOf(config)`), and the lesson layout and progress page pass theirs on. New `LABELS` keys: `showAnswer`, `answerShown`, `quizPick`, `quizRight`, `quizWrong`, `quizAnswer`, `rightAnswer`, `yourPick`, `learn`, `lessons`, `lessonsDone`, `doneOf`, `lessonDone`, `minutes`, `yourProgress`, `xpBadge`, `xpBadges`, `progressWaiting`, `progressBlocked`, `quizzesRight`, `quizzesScore`, `quizzesNone`, `badges`, `earned`, `notYet`, `upNext`, `statusDone`, `notStarted`, `resetProgress`, `resetConfirm`. What a site leaves out stays English, marked `lang="en"`. A Markdown quiz gets them through a component of the site's own (see the docs theme page).
