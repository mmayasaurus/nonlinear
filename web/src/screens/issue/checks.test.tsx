import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { choices, crew, samples } from '../../gallery/issue-samples.ts'
import type { PickerChoice } from '../../parts/picker.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { asRow } from './as-row.ts'
import { Facts } from './facts.tsx'
import { Holder } from './holder.tsx'
import { Means } from './means.tsx'
import type { To, Writing } from './props.ts'

const captured = new Map<string, readonly PickerChoice<string | number>[]>()
vi.mock('../../parts/picker.tsx', async (original) => {
  const actual = await original<typeof import('../../parts/picker.tsx')>()
  return {
    ...actual,
    Picker(props: Parameters<typeof actual.Picker>[0]) {
      captured.set(props.label, props.choices)
      return actual.Picker(props)
    },
  }
})

const nothing = () => undefined
const writing: Writing = {
  drafts: {},
  states: {},
  write: nothing,
  writeOver: nothing,
  putAway: nothing,
  takeOut: nothing,
  throwAway: nothing,
  saving: {},
  unsaved: [],
  onAgain: nothing,
  onLeave: nothing,
}
const to: To = {
  issue: (id) => `/issue/${id}`,
  file: (id) => `/file/${String(id)}`,
  project: '/project/1',
  history: '/issue/TST-14/history',
  labels: '/team/TST/labels',
}
const people = { crew, owner: 'Owner' }
const base: IssueView = samples['page']?.issue ?? (() => { throw new Error('missing page sample') })()

const text = (markup: string) => markup.replace(/<[^>]*>/g, '')

function renderFacts(issue: IssueView) {
  captured.clear()
  const { row, known } = asRow(issue, [], choices, crew)
  return renderToStaticMarkup(
    <ClaimQuestion rows={[row]} shown={[row]} known={known} returnTo={() => null} onEdit={nothing}>
      <Facts issue={issue} choices={choices} people={people} spent={null} to={to} writing={writing} onEdit={nothing} />
    </ClaimQuestion>,
  )
}

describe('Checked by and agent-check copy', () => {
  test('Facts does not say the team rule is You while a same-run check waits', () => {
    const waiting: IssueView = {
      ...base,
      status: 'Needs a check',
      status_kind: 'needs_check',
      own_proof_level: null,
      proof_level: 'owner',
      owner_accepts: true,
      waiting_check_by: 'agent-b',
    }
    const html = renderFacts(waiting)
    expect(html).not.toContain('As its team has it (You)')
    const checkedBy = captured.get('Checked by')
    expect(checkedBy?.[0]?.name).toBe('As its team has it')
  })

  test('Facts says An agent when own_checks is on', () => {
    const ownAgent: IssueView = {
      ...base,
      claim: null,
      status: 'Needs a check',
      status_kind: 'needs_check',
      own_proof_level: null,
      proof_level: 'agent',
      owner_accepts: false,
      waiting_check_by: null,
      own_checks: true,
    }
    const facts = text(renderFacts(ownAgent))
    expect(facts).toContain('As its team has it (An agent)')
    expect(facts).not.toContain('Another agent')
    const agentChoice = captured.get('Checked by')?.find(({ id }) => id === 'agent')
    expect(agentChoice?.name).toBe('An agent')
    expect(agentChoice?.note).not.toContain('didn’t work on it')
  })

  test('Holder does not say didn’t work on it when own_checks is on', () => {
    const ownAgent: IssueView = {
      ...base,
      claim: null,
      status: 'Needs a check',
      status_kind: 'needs_check',
      own_proof_level: null,
      proof_level: 'agent',
      owner_accepts: false,
      waiting_check_by: null,
      own_checks: true,
    }
    const holder = text(renderToStaticMarkup(
      <Holder issue={ownAgent} people={people} statuses={choices.statuses} writing={writing} onEndClaim={nothing} onGive={nothing} />,
    ))
    expect(holder).not.toContain('didn’t work on it')
    expect(holder).toContain('An agent finds it when it asks what it could do')
  })

  test('Means says an agent rather than another agent when own_checks is on', () => {
    const working: IssueView = {
      ...base,
      claim: null,
      status: 'In progress',
      status_kind: 'progress',
      own_proof_level: null,
      proof_level: 'agent',
      owner_accepts: false,
      waiting_check_by: null,
      own_checks: true,
    }
    const means = text(renderToStaticMarkup(
      <Means issue={working} to={to} writing={writing} onMeans={nothing} />,
    ))
    expect(means).toContain('. Then an agent checks it.')
    expect(means).not.toContain('another agent')
  })

  test('Facts, Holder and Means still say another agent when own_checks is off', () => {
    const otherAgent: IssueView = {
      ...base,
      claim: null,
      status: 'Needs a check',
      status_kind: 'needs_check',
      own_proof_level: null,
      proof_level: 'agent',
      owner_accepts: false,
      waiting_check_by: null,
      own_checks: false,
    }
    const facts = text(renderFacts(otherAgent))
    expect(facts).toContain('As its team has it (Another agent)')
    const agentChoice = captured.get('Checked by')?.find(({ id }) => id === 'agent')
    expect(agentChoice?.name).toBe('Another agent')
    expect(agentChoice?.note).toBe('One that didn’t work on it')

    const holder = text(renderToStaticMarkup(
      <Holder issue={otherAgent} people={people} statuses={choices.statuses} writing={writing} onEndClaim={nothing} onGive={nothing} />,
    ))
    expect(holder).toContain('An agent that didn’t work on it finds it when it asks what it could do.')

    const working: IssueView = { ...otherAgent, status: 'In progress', status_kind: 'progress' }
    const means = text(renderToStaticMarkup(
      <Means issue={working} to={to} writing={writing} onMeans={nothing} />,
    ))
    expect(means).toContain('. Then another agent checks it.')
  })

  test('activity comment headers let a long checker name wrap', () => {
    const css = readFileSync(join(import.meta.dirname, 'issue.css'), 'utf8')
    const head = css.slice(css.indexOf('.issue-said-head'), css.indexOf('.issue-well'))
    expect(head).toMatch(/>\s*strong\s*\{[^}]*min-width:\s*0/s)
    expect(head).toMatch(/>\s*strong\s*\{[^}]*overflow-wrap:\s*anywhere/s)
  })
})
