---
'@clarusjs/content': patch
---

A quiz question with no inline Markdown fills no `question` slot. A quiz component written before the slot existed keeps rendering such questions from `[question]`. A question with code, emphasis or links still needs `<slot name="question">` in a custom quiz component; the `quiz` option's reference now says so (#1190).
