import { expect, test } from 'vitest'
import { articles, type Article } from '../../guide/articles.ts'
import { screens } from '../all.ts'
import { isBuilt } from '../shell/screen.ts'
import { articleFor, findArticles } from './search.ts'
import { howItStands } from './use-guide.ts'

const sample = articles.find((article) => article.id === 'trash')
if (!sample) throw new Error('There is no article for the trash.')
const cycles: Article = { ...sample, id: 'cycles', title: 'Cycles', screens: ['/team/:team/settings/cycles'], words: ['period'] }

test('every screen, page and dialog has a guide article', () => {
  const missing = []
  for (const { address, pages } of screens.filter(isBuilt)) {
    for (const page of pages ? Object.keys(pages) : [undefined]) {
      if (!articleFor(address, page, articles)) missing.push([address, page])
    }
  }
  expect(missing).toEqual([])
})

test('an article names a particular page, even at an address with a team in it', () => {
  const at = '/team/:team/settings/:page?'
  expect(articleFor(at, 'cycles', [cycles])).toBe(cycles)
  expect(articleFor(at, 'general', [cycles])).toBeUndefined()
  expect(articleFor('/trash', undefined, articles)).toBe(sample)
  expect(articleFor('/issue/:issue', undefined, articles, '?view=code')?.id).toBe('code-tab')
  expect(articleFor('/issue/:issue', undefined, articles, '?view=code', false)?.id).toBe('issue')
  expect(articleFor('/docs', undefined, articles, '?doc=1')?.id).toBe('pages')
  expect(articleFor('/docs', undefined, articles, '?folder=1&path=notes')?.id).toBe('mac-folders')
  expect(articleFor('/docs', undefined, articles, '?folder=1', false)?.id).toBe('docs')
  expect(articleFor('/docs', undefined, articles, '?doc=home')?.id).toBe('docs')
})

test('search goes by the words people see and says why a name from another app matched', () => {
  const other = { ...cycles, id: 'other', title: 'Planning', text: 'A sprint includes several cycles.\n\n## Milestones\n\nBody-only detail.' }
  expect(findArticles([other, cycles], 'SPRÍNT')).toEqual([
    { article: cycles, why: 'Called “sprint” in other apps', otherName: true },
    { article: other, why: 'In the first paragraph' },
  ])
  // Without body text (for ⌘K): title, other words and headings count, not body text.
  expect(findArticles([other, cycles], 'SPRÍNT', { inBody: false })).toEqual([
    { article: cycles, why: 'Called “sprint” in other apps', otherName: true },
  ])
  expect(findArticles([other, cycles], 'milestones', { inBody: false })).toEqual([
    { article: other, why: 'In “Milestones”' },
  ])
  expect(findArticles([other, cycles], 'detail', { inBody: false })).toEqual([])
  expect(findArticles([other, cycles], 'cycles')[0]?.article).toBe(cycles)
  expect(findArticles(articles, 'back/BRING')[0]?.article.id).toBe('bring-back')
  expect(findArticles(articles, 'guide:bring-back')).toEqual([])
  expect(findArticles(articles, '  ')).toEqual([])
})

test('the guide needs room for itself and 640 pixels of the screen', () => {
  expect(howItStands(640 + 384)).toBe('beside')
  expect(howItStands(639 + 384)).toBe('over')
})
