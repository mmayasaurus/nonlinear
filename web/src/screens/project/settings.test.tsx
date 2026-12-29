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
  expect(page).toContain('Copy it')
  expect(page).toContain('Throw mine away')
})
