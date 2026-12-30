import { expect, test } from 'vitest'
import { articles, type Article } from '../../guide/articles.ts'
import { articleFor, findArticles } from './search.ts'
import { guidePress, howItStands, SAME_PRESS } from './use-guide.ts'

const sample = articles.find((article) => article.id === 'trash')
if (!sample) throw new Error('There is no article for the trash.')
const cycles: Article = { ...sample, id: 'cycles', title: 'Cycles', screens: ['/team/:team/settings/cycles'], words: ['period'] }

test('an article names a particular page, even at an address with a team in it', () => {
  const at = '/team/:team/settings/:page?'
  expect(articleFor(at, 'cycles', [cycles])).toBe(cycles)
  expect(articleFor(at, 'general', [cycles])).toBeUndefined()
  expect(articleFor('/trash', undefined, articles)).toBe(sample)
})

test('search goes by the words people see and says why a name from another app matched', () => {
  const other = { ...cycles, id: 'other', title: 'Planning', text: 'A sprint includes several cycles.' }
  expect(findArticles([other, cycles], 'SPRÍNT')).toEqual([
    { article: cycles, why: 'Called “sprint” in other apps' },
    { article: other, why: 'In the first paragraph' },
  ])
  expect(findArticles([other, cycles], 'cycles')[0]?.article).toBe(cycles)
  expect(findArticles(articles, 'back/BRING')[0]?.article.id).toBe('bring-back')
  expect(findArticles(articles, 'guide:bring-back')).toEqual([])
  expect(findArticles(articles, '  ')).toEqual([])
})

test('the guide needs room for itself and 640 pixels of the screen', () => {
  expect(howItStands(640 + 384)).toBe('beside')
  expect(howItStands(639 + 384)).toBe('over')
})

test('one press heard by both the page and the Help menu counts once, in either order', () => {
  const mayToggle = guidePress()
  // Key then menu within the same press: second does nothing, next press counts again.
  expect(mayToggle('key', 1_000)).toBe(true)
  expect(mayToggle('menu', 1_020)).toBe(false)
  expect(mayToggle('key', 1_050)).toBe(true)
  expect(mayToggle('menu', 1_070)).toBe(false)
  // Menu then key within the same press.
  expect(mayToggle('menu', 2_000)).toBe(true)
  expect(mayToggle('key', 2_000 + SAME_PRESS)).toBe(false)
  // Two presses from the same side (a plain browser or two menu clicks) both count.
  expect(mayToggle('key', 3_000)).toBe(true)
  expect(mayToggle('key', 3_010)).toBe(true)
  expect(mayToggle('menu', 4_000)).toBe(true)
  expect(mayToggle('menu', 4_010)).toBe(true)
  // After the window has passed, the other side counts as a new press.
  expect(mayToggle('key', 4_010 + SAME_PRESS + 1)).toBe(true)
})
