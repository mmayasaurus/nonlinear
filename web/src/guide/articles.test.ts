import { expect, test } from 'vitest'
import { articleById, articles } from './articles.ts'
import { formsIn } from './forms.ts'
import { named } from './names.ts'

test('each name in the guide leads to an article or a name in the app', () => {
  const missing: string[] = []
  for (const article of articles) {
    const file = `guide/articles/${article.id}.md`
    for (const form of formsIn(article.text)) {
      if ('button' in form || 'non' in form || 'picture' in form || 'setting' in form) continue
      if (named(form, {})) continue
      for (const [kind, value] of Object.entries(form)) {
        missing.push(`${file}: ${kind === 'article' ? 'guide' : kind}:${value}`)
      }
    }
    for (const screen of article.screens) {
      if (!named({ screen }, {})) missing.push(`${file}: screens: ${screen}`)
    }
    for (const field of ['does', 'related'] as const) {
      for (const id of article[field]) {
        if (!articleById(id)) missing.push(`${file}: ${field}: ${id}`)
      }
    }
  }
  expect(missing).toEqual([])
})
