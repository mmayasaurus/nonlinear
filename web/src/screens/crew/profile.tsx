import { SETTINGS } from '../settings/table.ts'
import { activeScreen } from '../../parts/panes/active.ts'
import { useRef, useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useRows, useSend } from '../../store/hooks.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { byRules, rulesPageOf } from '../house-rules/live.tsx'
import { PickIssue } from '../map/tie-menus.tsx'
import { roomHref } from '../rooms/live.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { entryNow, useAddress } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { isLimited } from './agent-draft.ts'
import { agentLine } from './crew-page.tsx'
import './profile.css'

export function Profile({ crew, next, children, onPause, onSignOn, contextSettings }: {
  contextSettings: ReactNode
  crew: CrewView
  /** What changes with its next start. */
  next?: string | undefined
  children: ReactNode
  onPause: () => void
  onSignOn: () => void
}) {
  const { id, name, family, portrait, strengths, account, teams } = crew
  const built = useIsBuilt()
  const { entry } = useAddress()
  // Retirement takes the profile away before the address changes.
  const screen = useGoesAway<HTMLDivElement>(() => agentLine(id) ?? activeScreen().querySelector<HTMLElement>('.crew-list'), () => entryNow() !== entry)
  const off = useNotNow()
  const giving = useSend()
  const rules = useAnswer({ window: { rules_of: { crew: id, project: null } } }, byRules)
  return (
    <div ref={screen} className="crew-screen">
      <PageHead title={name} behind={{ name: 'Crew', href: '/crew' }} />
      <Scroller label={name} className="agent-profile" place="agent-profile">
        <header>
          <Portrait name={name} face={portrait} size={96} silent />
          <div>
            <h2><Words>{name}</Words> <small><Words>{family}</Words></small></h2>
            {strengths && <strong><Words>{strengths}</Words></strong>}
            <p><Words>{account ?? 'No account'}</Words> · <Words>{isLimited(crew) ? teams.join(', ') || 'All teams in Trash' : 'Works in every team'}</Words></p>
            {next && <p><Words>{next}</Words></p>}
            {rules.answer?.last_model && <p>Last model used · <Words>{rules.answer.last_model}</Words></p>}
            <div className="work-actions">
              {built('/rooms') && <Button look="primary" href={roomHref({ one: id })}><Title lines={1}>{`Message ${name}`}</Title></Button>}
              <Give crew={crew} off={off} sending={giving} />
              <Button off={off} onPress={onPause}>Pause new work…</Button>
              <Button onPress={onSignOn}>Sign-on instructions</Button>
            </div>
            {giving.refused && <p role="alert"><Words>{giving.refused}</Words></p>}
          </div>
        </header>
        <div className="profile-body">
          <div>
            {children}
            {built('/history') && <p><TextLink href={`${addressOf('/history')}?by=agents`}>View history for all agents</TextLink></p>}
            {built('/usage/:page?', 'work') && <p><TextLink href={addressOf('/usage/:page?', { page: 'work' })}>View work stats for all agents</TextLink></p>}
          </div>
          <div>
            <h3>Memory and rule files</h3>
            {contextSettings}
            <h3>Rules</h3>
            {rules.problem && <p role="alert"><Words>{rules.problem}</Words></p>}
            {!rules.answer && !rules.problem && <p role="status">Loading rules…</p>}
            {rules.answer?.rules.length === 0 && <p>No rules apply here.</p>}
            {rules.answer?.rules.slice(0, 5).map((rule) => <p key={rule.id}><Words>{rule.words}</Words></p>)}
            {rules.answer && rules.answer.rules.length > 5 && <p>Showing 5 of {rules.answer.rules.length} rules.</p>}
            {built(SETTINGS, 'rules') && <Button href={rulesPageOf('gets', String(id))}>View all rules</Button>}
          </div>
        </div>
      </Scroller>
    </div>
  )
}

function Give({ crew, off, sending }: { crew: CrewView; off: string | undefined; sending: ReturnType<typeof useSend> }) {
  const [open, choose] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const rows = useRows()
  const { send, changed, isSaving } = sending
  const why = off ?? (crew.on_shift ? undefined : 'Only agents on shift can take a claim.')
  return <>
    <Button ref={button} off={why} isPending={isSaving} onPress={() => { changed(); choose(true) }}>{`Give ${crew.name} an issue…`}</Button>
    {open && <PickIssue title={`Give ${crew.name} an unclaimed issue`} off={why}
      anchor={button} returnTo={() => button.current} onClose={() => { choose(false) }}
      all={rows.filter((row) => !row.claim && row.status_kind !== 'triage' && row.status_kind !== 'needs_check' && (!isLimited(crew) || crew.teams.includes(row.team)))}
      refused={() => undefined}
      onPick={(id) => {
        choose(false)
        // Never take a claim that somebody made while the menu was open.
        send({ owner: { end_claim: { id, move_to: crew.id, had: null } } }, () => { toast({ text: `${crew.name} has ${id} now.` }) })
      }} />}
  </>
}
