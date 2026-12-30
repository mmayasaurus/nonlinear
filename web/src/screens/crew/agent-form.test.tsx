import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { draftAfter, type Draft, type Drafting } from '../../parts/drafts.ts'
import { asItWas } from './agent-draft.ts'
import { AgentForm } from './agent-form.tsx'

// Take the form's submit handler without opening a window.
let submit: () => void
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog({ children: [form] }: { children: [ReactElement<{ onSubmit: (event: { preventDefault: () => void }) => void }>] }) {
    submit = () => { form.props.onSubmit({ preventDefault: () => undefined }) }
    return null
  },
}))

for (const [later, teams] of [['strengths'], ['name'], [undefined], ['name', 'every'], ['name', 'only TST']] as const) {
  test(`after a save, a draft goes on from what was sent: ${later ?? 'nothing left'}, ${teams ?? 'same teams'}`, () => {
    const was = { id: 3, name: 'agent-a', family: '', portrait: null, strengths: 'Before', account: null, teams: [], teams_in_trash: ['WEB'], on_shift: true }
    let drafts: Record<string, Draft> = {}
    const writing: Drafting = {
      get drafts() { return drafts },
      write(name, text, from = '') { drafts[name] = { from: drafts[name]?.from ?? from, text } },
      putAway(name, sent, saved) {
        const left = draftAfter(drafts[name], sent, saved)
        if (left) drafts[name] = left
        else writing.throwAway(name)
      },
      throwAway(name) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
    }
    writing.write('agent 3 strengths', ' Sent ', 'Before')
    if (teams) writing.write('agent 3 teams', teams, 'only / WEB')
    const after = teams === 'only TST' ? ['TST'] : []
    let saved: () => void = () => { throw new Error('Nothing was sent') }
    renderToStaticMarkup(
      <AgentForm
        was={was} crew={[was]} retired={[]} accounts={[]} teams={[]} accountsHref="#" writing={writing} drop={writing.throwAway} onClose={() => undefined}
        onChange={(changes, then) => {
          expect(changes).toEqual([
            { field: 'strengths', from: 'Before', to: 'Sent' },
            ...(teams ? [{ field: 'teams', from: [], to: after }] : []),
          ])
          saved = then
        }}
      />,
    )
    submit()
    if (later) writing.write(`agent 3 ${later}`, 'Later', 'agent-a')
    // The teams were changed once more, too.
    if (teams) writing.write('agent 3 teams', 'only NEW')
    saved()
    if (!later) expect(drafts).toEqual({})
    else {
      expect(drafts[`agent 3 ${later}`]?.text).toBe('Later')
      const now = { ...was, name: 'agent-b', strengths: 'Elsewhere', teams: ['ELSE'], teams_in_trash: [] }
      const [its, goesOn] = [asItWas(drafts, now), later === 'strengths' ? { strengths: 'Sent' } : { name: 'agent-a' }]
      expect(its).toEqual({ ...now, ...goesOn, ...(teams && { teams: after, teams_in_trash: teams === 'every' ? [] : ['WEB'] }) })
    }
  })
}
