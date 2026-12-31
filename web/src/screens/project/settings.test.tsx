import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { ProjectSettings, type ProjectSettingsProps } from './settings.tsx'

test('the name somebody was writing is still there when the project opens without its lead', () => {
  const props = {
    project: known.projects[0], crew: [], labels: [], useUnsaved: () => [],
    useField: (_what: unknown, field: string) => ({ value: field === 'shown_name' ? 'A local name' : '', isWritten: field === 'shown_name' }),
  } as unknown as ProjectSettingsProps
  const page = renderToStaticMarkup(<ProjectSettings {...props} />)
  expect(page).toContain('A local name')
  expect(page).toContain('Copy draft')
  expect(page).toContain('Discard my draft')
})

test('what a project is for keeps its lines when it is changed in the settings', () => {
  const goal = 'Read the plan first.\nThen ask.'
  const props = {
    project: { ...known.projects[0], goal }, crew: [], labels: [], useUnsaved: () => [],
    useField: (_what: unknown, field: string) => ({ value: field === 'goal' ? goal : '', isWritten: false }),
  } as unknown as ProjectSettingsProps
  const page = renderToStaticMarkup(<ProjectSettings {...props} />)
  // A field of one line drops every line break as soon as somebody types in it.
  expect(page).toMatch(/<textarea[^>]*>Read the plan first\.\nThen ask\.<\/textarea>/)
})
