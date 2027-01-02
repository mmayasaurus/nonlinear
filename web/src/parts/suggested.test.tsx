import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { SuggestionView } from '../wire/SuggestionView.ts'
import { Suggested } from './suggested.tsx'

const one: SuggestionView = {
  id: 4, revision: 7, author: 'agent-a', at: 0, why: 'Clearer.', refused: false, helped: [], sections: [], decided: null, may_decide: true,
  places: [{ was: 'It ends.', now: 'It expires.' }, { was: '| The next one |', now: '| The next agent |' }, { was: 'Goes.', now: '' }],
  changed: [], replies: [{ id: 1, author: 'agent-b', body: 'That helps.', change_ref: null, at: 0 }],
}
const nothing = () => undefined
const html = (over: Partial<SuggestionView>) => renderToStaticMarkup(
  <Suggested one={{ ...one, ...over }} isOpen showsText onOpen={nothing} people={{ owner: 'You', crew: [] }}
    useDrafts={() => ({ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing })}
    onAnswer={() => Promise.resolve()} onReply={() => Promise.resolve()} />,
)

test('both texts of a passage show, and one that changed since can’t be accepted', () => {
  const shown = html({})
  // Taken out and put in, in a paragraph, a row of a table and where nothing stays.
  expect(shown).toMatch(/removed <\/span>ends.*added <\/span>expires/)
  expect(shown).toMatch(/removed <\/span>(<[^>]*>)*one.*added <\/span>(<[^>]*>)*agent/)
  expect(shown).toMatch(/removed <\/span>Goes\./)
  // A heading comes right below the name of the page, however small it is in the text.
  expect(html({ places: [{ was: '## When it ends', now: '## When it expires' }] })).toMatch(/<h3 [^>]*>.*expires/)
  expect(shown).not.toContain('has changed since')
  const changed = html({ places: [], changed: [{ line: 0, was: null, now: 'It stops.', text: 'It expires.' }] })
  expect(changed).toContain('This part has changed since')
  expect(changed).toContain('It stops.')
  expect(changed).toContain('expires')
  expect(changed).toMatch(/aria-disabled="true"[^>]*>(<[^>]*>)*Accept/)
  expect(html({ may_decide: false })).toContain('You can’t answer this any more.')
})
