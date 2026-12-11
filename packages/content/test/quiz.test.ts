// #158: ::: quiz blocks (lessons): static HTML that works without JavaScript, or a quiz component (an island).
import { expect, test } from 'vitest'
import { compile } from 'clarusjs/compiler'
import markdown from '../src/index.ts'

const lesson = '---\nsteps: true\n---\n'
const quiz = '::: quiz What does a `{{ }}` hole print?\n- [ ] Raw HTML\n- [x] The value, **escaped**\n- [ ] Nothing\n\nHoles always escape.\n:::\n'
const html = (code: string, options = {}) => markdown({ layout: false, ...options }).toTscl(code, '/a/src/pages/learn/x.md', { route: '/learn/x', root: '/a', addDependency: () => {} })
const server = (out: string) => compile(out, { file: 'x.tscl', target: 'server' })

test('a quiz is static HTML: the question, radio options, and the answer with its explanation in a <details>', () => {
  const out = html(lesson + quiz)
  expect(out).toContain('<div class="quiz" data-quiz="quiz-0">')
  expect(out).toContain('<p class="quiz-question" id="quiz-0-q">What does a <code>&#123;&#123; }}</code> hole print?</p>')
  expect(out).toContain('<div class="quiz-options" role="radiogroup" aria-labelledby="quiz-0-q">')
  expect(out).toContain('<label><input type="radio" name="quiz-0" value="1"> The value, escaped</label>')
  expect(out).toMatch(/<details class="quiz-answer"><summary>Show the answer<\/summary><p class="quiz-correct">Answer: The value, escaped<\/p>\n<p>Holes always escape\.<\/p>\n<\/details><\/div>/)
  expect(() => server(out)).not.toThrow()
})

test('two quizzes get their own names', () => {
  expect(html(lesson + quiz + '\n' + quiz)).toContain('name="quiz-1"')
})

test('with a quiz component, the quiz renders through it, the explanation in its slot', () => {
  const out = html(lesson + quiz, { quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl' } })
  expect(out).toMatch(/^@import quiz from '@clarusjs\/theme-docs\/quiz\.tscl'$/m)
  expect(out).toContain(`<quiz [name]="'quiz-0'" [question]="'What does a {{ }} hole print?'" [options]="['Raw HTML', 'The value, escaped', 'Nothing']" [answer]="1">`)
  expect(() => server(out)).not.toThrow()
  expect(out).toMatch(/<p>Holes always escape\.<\/p>\n<\/quiz>/)
})

test('a quiz needs exactly one right answer, and is for lessons unless quizzes are allowed everywhere', () => {
  expect(() => html(lesson + '::: quiz Q?\n- [ ] a\n- [ ] b\n:::\n')).toThrow(/x\.md: a quiz needs exactly one right answer \(- \[x\]\)/)
  expect(() => html(lesson + '::: quiz Q?\n- [x] a\n- [x] b\n:::\n')).toThrow(/exactly one right answer/)
  // A list after the block isn't its options.
  expect(() => html(lesson + '::: quiz Q?\nNo list.\n:::\n\n- [x] a\n')).toThrow(/exactly one right answer/)
  expect(() => html(quiz)).toThrow(/x\.md: ::: quiz is for lessons \(frontmatter steps: true\); markdown\(\{ quizzes: 'everywhere' \}\) allows it on any page/)
  expect(html(quiz, { quizzes: 'everywhere' })).toContain('class="quiz"')
})

test('a quiz component gets its question and options as plain text: <, & and quotes aren\'t escaped twice', () => {
  const src = '::: quiz Which components ship <b>"JS"</b> & why?\n- [ ] Every component\n- [x] Only components with a `<script>`\n- [ ] Tom\'s "page"\n\nOnly islands.\n:::\n'
  const out = html(lesson + src, { quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl' } })
  // Binding values are JavaScript: the strings hold the text itself, never HTML entities (the template escapes once).
  expect(out).toContain(`[options]="['Every component', 'Only components with a <script>', 'Tom\\'s \\u0022page\\u0022']"`)
  expect(out).toContain(`[question]="'Which components ship \\u0022JS\\u0022 & why?'"`)
  expect(out).not.toContain('&lt;')
  expect(() => server(out)).not.toThrow()
})

test('#1190: a quiz component gets its question\'s inline Markdown in a question slot (the plain text stays the prop)', () => {
  const out = html(lesson + quiz, { quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl', slot: true } })
  expect(out).toContain(`[answer]="1">@slot('question') {What does a <code>&#123;&#123; &#125;&#125;</code> hole print?}`)
  expect(() => server(out)).not.toThrow()
})

// #1346 review: a link in the question goes to its page's route, as links in the page's text do
test('a page link in a quiz question becomes its route, in the static quiz and in the slot', () => {
  const q = '::: quiz See [the next lesson](./next.md#a) or [MDN](https://developer.mozilla.org/)\n- [ ] No\n- [x] Yes\n:::\n'
  for (const options of [{}, { quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl', slot: true } }]) {
    const out = html(lesson + q, options)
    expect(out).toContain('href="/learn/next#a"')
    expect(out).not.toContain('./next.md')
    expect(out).toContain('href="https://developer.mozilla.org/"')
  }
})

// #1346 review: a quiz component written before the question slot (#1190) has none, and a component throws on a fill
// for a slot it lacks. The slot is opt-in (quiz.slot): without it no question fills one, formatted or not, and the
// question shows as plain text from [question], as before.
test('without quiz.slot no question fills the slot; with it, a formatted one does and a plain one needn\'t', () => {
  const old = { quiz: { tag: 'quiz', from: './my-quiz.tscl' } }
  const formatted = html(lesson + quiz, old)
  expect(formatted).not.toContain("@slot('question')")
  expect(formatted).toContain('[question]="\'What does a {{ }} hole print?\'"')
  const withSlot = { quiz: { tag: 'quiz', from: '@clarusjs/theme-docs/quiz.tscl', slot: true } }
  expect(html(lesson + quiz, withSlot)).toContain("@slot('question')")
  expect(html(lesson + '::: quiz Which one is right?\n- [ ] No\n- [x] Yes\n:::\n', withSlot)).not.toContain("@slot('question')")
})
