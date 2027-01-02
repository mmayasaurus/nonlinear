import { expect, test } from 'vitest'
import { formsIn } from './forms.ts'
import { named } from './names.ts'

test('only forms a reader sees count, in reading order, including ones in lists', () => {
  const text = [
    'See [claims][more] or `key:command`.',
    '', '~~~', '`flag:stuck` [words](guide:none)', '~~~',
    '', '    `button:Nothing`', '',
    '1. **`button:Restore`** on `screen:/trash`.',
    '2. `word:claim` `non:brief` `flag:stuck` `setting:notices.stuck`',
    '', '![Trash](gallery:prefs?show=Trash)', '', '[more]: guide:claims',
  ].join('\n')
  expect(formsIn(text)).toEqual([
    { article: 'claims' }, { key: 'command' }, { button: 'Restore' }, { screen: '/trash' },
    { word: 'claim' }, { non: 'brief' }, { flag: 'stuck' }, { setting: 'notices.stuck' }, { picture: 'prefs?show=Trash' },
  ])
})

test('a missing name gives no answer and a screen only leads somewhere when its address can be filled', () => {
  expect(named({ screen: '/issue/:issue/history' }, {})).toEqual({ words: 'History of an issue' })
  expect(named({ screen: '/issue/:issue/history' }, { issue: 'TST-12' })?.href).toBe('/issue/TST-12/history')
  expect(named({ screen: '/settings/appearance' }, {})?.href).toBe('/settings/appearance')
  expect(named({ screen: '/usage/plans' }, {})?.words).toBe('Usage and stats: AI plans')
  expect(named({ screen: '/team/:team/settings/general' }, {})?.words).toBe('Settings of a team: General')
  expect(['/settings', '/settings/:page?'].map((screen) => named({ screen }, { page: 'appearance' })?.href)).toEqual(['/settings', '/settings/appearance'])
  expect(named({ setting: 'word-count' }, {})).toEqual({ words: 'Word count while editing', href: '/settings?setting=word-count' })
  expect(named({ word: 'claim' }, {})?.about).toBeTruthy()
  expect(named({ word: 'claim|claims' }, {})).toMatchObject({ words: 'claims' })
  expect(named({ article: 'claims' }, {})?.words).toBeTruthy()
  for (const form of [
    { key: 'missing' }, { flag: 'missing' }, { word: 'missing' }, { word: 'claim|' }, { word: 'claim|a|b' }, { setting: 'notices.stuck' },
    { article: 'missing' }, { screen: '/settings/missing' }, { button: '' }, { picture: '' }, { non: '' },
  ]) expect(named(form, {})).toBeUndefined()
})
