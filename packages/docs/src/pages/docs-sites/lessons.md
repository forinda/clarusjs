---
title: "Lessons and progress"
group: "Lessons"
order: 5
description: "Turn a section into lessons: steps, a lesson bar, progress, XP and badges kept in the browser."
---

# Lessons and progress

<p class="td-lead">A section of the docs can be a course: each page a lesson in steps, with progress, XP and badges kept in the reader's browser.</p>

## Lessons

`@clarusjs/theme-docs/lesson.tscl` is a layout for tutorials: a focused header, the lesson, and an action bar fixed to the bottom. A lesson is a Markdown page with `steps: true`, so each `##` section is a step:

```md
---
title: "Install and a first page"
layout: /src/layouts/lesson.tscl
steps: true
minutes: 5
---

# Install and a first page

## Read
…
## Write
…
```

- **Header:** a ✕ to leave (the section's link), "Learn · Lesson 1 of 6" (the lessons are the items of the config section the page is in), one segment per step, and a `header-end` slot.
- **One step at a time:** with JavaScript, the bar shows one step, with Back, the step's name and Continue; the URL follows the step (`#write`) and the segments fill in. After the last step, Continue goes to the next lesson. Without JavaScript the bar stays hidden and the lesson is one plain page; the segments jump to each step.
- **Quizzes:** on a step with a quiz the main button is **Check**: the bar turns green ("Correct!") or red ("Not quite", with the right answer), then Continue. The quiz marks the right option and a wrong pick in words as well as colour.
- **Code beside the text:** from 1024px, a step's code blocks and `.td-result` boxes sit in a column to the right of its text.
- **Reduced motion:** steps change without animation.
- **The path:** with `learn` set (below), from 1024px a lesson has the path beside it: the course (its sidebar group) and how many lessons are done, each lesson with the XP it can earn (50, plus 10 a step and 20 a quiz, counted from the page) and its frontmatter `minutes`, marked done, next or locked from your progress, this lesson's steps following along, and your XP and badges, linking to the progress page.

## Progress, XP and badges

Tell the theme which section is Learn and where its progress page is, and lessons keep track of what was done:

```ts
export const config: ThemeConfig = {
  // …
  learn: { section: 'learn', progress: '/learn/progress' },
}
```

```tscl [src/pages/learn/progress.tscl]
@import learnProgress from '@clarusjs/theme-docs/learn-progress.tscl'
…
<learn-progress [config]="config" />
```

- **Kept in the browser only:** steps seen, lessons finished and the first answer to each quiz go in one `localStorage` key (`clarusjs-learn`, versioned). Nothing is sent anywhere; there are no accounts.
- **XP and badges** are computed from it: 10 XP a step, 50 a lesson, 20 a quiz answered right the first time. Badges: First lesson, Halfway, Path complete, Sharp (5 quizzes right).
- **Where it shows:** an XP chip in the lesson header and on the section's pages; in the Learn sidebar each lesson is marked done, up next or not started (a hint: every lesson stays open); the progress page has XP, lessons, quiz accuracy, badges and a Reset button.
- **When storage is blocked** the progress page says so and lessons work as usual; without JavaScript the progress page lists the lessons as links.
- Finishing the last lesson, and ✕ in a lesson, lead to the progress page.
- **Code beside the text or inline:** see [split or stacked](#split-or-stacked).

### Split or stacked

From 1024px wide, a lesson shows a step in one of four ways. Set one for the whole site:

```ts
learn: { section: 'learn', progress: '/learn/progress', layout: 'stacked' }, // 'split' is the default
```

<lesson-layouts />

- **Pick `'split'` when steps are "read this, then type that":** short text about one block of code, its result beside it. The reader keeps the explanation in view while copying, without scrolling back. This site's [Learn](/learn/first-page) lessons are split.
- **Pick `'stacked'` when the text walks through the code:** several blocks per step with a paragraph between each, prose that refers to "the line above", or wide code (tables, long commands) that would wrap in half the width.
- **The `-reverse` variants lead with the code:** `'split-reverse'` puts the code column on the left, for steps where the code is the point and the text explains it; `'stacked-reverse'` puts each step's code right under its heading, then the text, at every width.
- **On a phone, split is stacked:** below 1024px there's no room for two columns, so `'split'` and `'split-reverse'` both show the text, then the code. Screen readers and the Tab key meet the text first in both split layouts; in `'stacked-reverse'` they meet the code first, as you see it.
- **How it works:** in the browser, each step's code blocks, code groups (whole, tabs and all), samples and results (`.code-block`, `.code-group`, `.td-sample`, `pre`, `.td-result`) move to a column beside the rest, in their order. A step with none stays one column. Without JavaScript a lesson is stacked.

#### One lesson, its own layout

A lesson's frontmatter picks its layout, over the site's:

```md
---
layout: /src/layouts/lesson.tscl
steps: true
lessonLayout: split-reverse
---
```

On this site, [Templates](/learn/templates) is `split-reverse` and [Pages and data](/learn/pages-and-data) is `stacked-reverse`; the other lessons follow the site's `'split'`. A value that isn't one of the four is ignored.

`@clarusjs/content` passes a page's frontmatter to its layout as `frontmatter`. If your site wraps the theme's lesson layout in its own (as this site's `src/layouts/lesson.tscl` does), declare it and pass it on:

```tscl
<lesson-theme [config]="theme" [title]="props.title" [path]="props.path" [frontmatter]="props.frontmatter"><slot /></lesson-theme>
```
