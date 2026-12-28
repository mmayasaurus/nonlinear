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

for (const later of ['strengths', 'name', undefined] as const) {
  test(`after a save, a draft goes on from what was sent: ${later ?? 'nothing left'}`, () => {
    const was = { id: 3, name: 'agent-a', family: '', portrait: null, strengths: 'Before', account: null, teams: ['TST'], teams_in_trash: [] }
    let drafts: Record<string, Draft> = {}
    const writing: Drafting = {
      get drafts() { return drafts },
      write(name, text) { drafts[name] = { from: '', text } },
      putAway(name, sent) {
        const left = draftAfter(drafts[name], sent)
        if (left) drafts[name] = left
        else writing.throwAway(name)
      },
      throwAway(name) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
    }
    writing.write('agent 3 was', JSON.stringify(was))
    writing.write('agent 3 strengths', ' Sent ')
    let saved: () => void = () => { throw new Error('Nothing was sent') }
    renderToStaticMarkup(
      <AgentForm
        was={was} crew={[was]} retired={[]} accounts={[]} teams={[]} accountsHref="#" writing={writing} onClose={() => undefined}
        onChange={(changes, then) => {
          expect(changes).toEqual([{ field: 'strengths', from: 'Before', to: 'Sent' }])
          saved = then
        }}
      />,
    )
    submit()
    if (later) writing.write(`agent 3 ${later}`, 'Later')
    saved()
    if (!later) expect(drafts).toEqual({})
    else {
      expect(drafts[`agent 3 ${later}`]?.text).toBe('Later')
      const now = { ...was, name: 'agent-b', strengths: 'Elsewhere' }
      expect(asItWas(drafts, now)).toEqual({ ...was, strengths: 'Sent' })
    }
  })
}
