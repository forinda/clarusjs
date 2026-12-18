---
title: "Quizzes"
group: "Lessons"
order: 6
description: "Quick checks inside Markdown lessons: questions with choices and explanations."
---

# Quizzes

<p class="td-lead">A question with choices and an explanation, written in Markdown, checked in the browser.</p>

In a lesson (frontmatter `steps: true`), `::: quiz` asks a question. Its task list is the options, with the right one ticked; whatever follows is the explanation:

```md
::: quiz Where does the page for `/about` live?
- [ ] `src/about.html`
- [x] `src/pages/about.tscl`

A page's path under `src/pages` is its URL.
:::
```

It is static HTML: the options are radio buttons and the answer is in a `<details>`, so it works without JavaScript. With `markdown({ quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl', slot: true } })` it renders through the theme's quiz (`slot: true` keeps the question's code and emphasis), whose options are an island: pick one, Check, and the right answer and the explanation show. In a lesson the action bar does the checking (see [Lessons](/docs-sites/lessons#lessons)). A quiz needs exactly one right answer; `markdown({ quizzes: 'everywhere' })` allows quizzes outside lessons.
