import { useRef, useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useRows, useSend, useWhichData } from '../../store/hooks.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { useLines } from '../history/live.tsx'
import { pastInWords } from '../history/past.ts'
import { STEP } from '../history/reader.ts'
import { byRules, rulesPageOf } from '../house-rules/live.tsx'
import { PickIssue } from '../map/tie-menus.tsx'
import { roomHref } from '../rooms/live.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { IssuesBehind, type Behind } from '../usage/behind.tsx'
import { Count, NotYet } from '../usage/numbers.tsx'
import { isLimited } from './agent-draft.ts'
import './profile.css'

export function Profile({ crew, children, onPause, onSignOn }: {
  crew: CrewView
  children: ReactNode
  onPause: () => void
  onSignOn: () => void
}) {
  const { id, name, family, portrait, strengths, account, teams } = crew
  const built = useIsBuilt()
  const off = useNotNow()
  const [behind, show] = useState<Behind | null>(null)
  const onShowIssues = (issues: string[], title: string) => { show({ issues, title, isOpen: true }) }
  const rules = useAnswer({ window: { rules_of: { crew: id, project: null } } }, byRules)
  const work = useAnswer({ window: { work_stats: { days: null } } }, { anyIssue: true, parts: ['usage', 'crew', 'projects', 'asks'] })
  const numbers = work.answer?.agents.find(({ agent }) => agent.id === id)
  const [count, setCount] = useState(STEP)
  const history = useLines(null, 'agents', count, useWhichData())
  const recent = history.lines.filter((line) => !line.by_person && line.by === name).slice(0, 5)
  return (
    <div className="crew-screen">
      <PageHead title={name} behind={{ name: 'Crew', href: addressOf('/crew/:page?') }} />
      <Scroller label={name} className="agent-profile" place="agent-profile">
        <header>
          <Portrait name={name} face={portrait} size={96} silent />
          <div>
            <h2><Words>{name}</Words> <small><Words>{family}</Words></small></h2>
            {strengths && <strong><Words>{strengths}</Words></strong>}
            <p><Words>{account ?? 'No account'}</Words> · <Words>{isLimited(crew) ? teams.join(', ') || 'All teams in Trash' : 'Works in every team'}</Words></p>
            {rules.answer?.last_model && <p>Last model used · <Words>{rules.answer.last_model}</Words></p>}
            <div className="work-actions">
              {built('/rooms') && <Button look="primary" href={roomHref({ one: id })}>{`Write to ${name}`}</Button>}
              <Give crew={crew} off={off} />
              <Button off={off} onPress={onPause}>Pause new work…</Button>
              <Button onPress={onSignOn}>Sign-on instructions</Button>
            </div>
          </div>
        </header>
        <div className="profile-body">
          <div>
            {children}
            <h3>Recent history</h3>
            {history.problem && <p role="alert"><Words>{history.problem}</Words></p>}
            {recent.length === 0 && !history.problem && !history.isLoading && <p>{history.hasMore ? 'No recent changes by this agent.' : 'No changes by this agent yet.'}</p>}
            {recent.map((line) => (
              <p key={line.event}>
                {line.issue && built('/issue/:issue') && <><TextLink href={addressOf('/issue/:issue', { issue: line.issue })}>{line.issue}</TextLink> · </>}
                <Words>{pastInWords(line)}</Words> · <When at={line.at} form="at" />
              </p>
            ))}
            {recent.length < 5 && history.hasMore && !history.problem && (
              <Button isPending={history.isLoading} onPress={() => { setCount(count + STEP) }}>Look further back</Button>
            )}
          </div>
          <div>
            <h3>In numbers</h3>
            {work.problem && <p role="alert"><Words>{work.problem}</Words></p>}
            {!work.answer && !work.problem && <NotYet off={off} />}
            {numbers && <div className="profile-counts">
              <p><strong><Count behind={numbers.finished} what={`finished by ${name}`} onShowIssues={onShowIssues} /></strong>{numbers.finished.count === 1 ? 'issue finished' : 'issues finished'}</p>
              <p><strong><Count behind={numbers.sent_back} what={`sent back to ${name}`} onShowIssues={onShowIssues} /></strong>sent back</p>
            </div>}
            <h3>Rules</h3>
            {rules.problem && <p role="alert"><Words>{rules.problem}</Words></p>}
            {rules.answer?.rules.length === 0 && <p>No rules apply here.</p>}
            {rules.answer?.rules.slice(0, 5).map((rule) => <p key={rule.id}><Words>{rule.words}</Words></p>)}
            {built('/crew/:page?', 'rules') && <Button href={rulesPageOf('gets', String(id))}>View all rules</Button>}
          </div>
        </div>
      </Scroller>
      <IssuesBehind behind={behind} issueHref={(issue) => built('/issue/:issue') ? addressOf('/issue/:issue', { issue }) : ''} onClose={() => { show(null) }} />
    </div>
  )
}

function Give({ crew, off }: { crew: CrewView; off: string | undefined }) {
  const [open, choose] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const rows = useRows()
  const { send, refused, isSaving } = useSend()
  const why = off ?? (crew.on_shift ? undefined : 'Only agents on shift can take a claim.')
  return <>
    <Button ref={button} off={why} isPending={isSaving} onPress={() => { choose(true) }}>{`Give ${crew.name} an issue…`}</Button>
    {open && <PickIssue title={`Give ${crew.name} an unclaimed issue`} off={why}
      anchor={button} returnTo={() => button.current} onClose={() => { choose(false) }}
      all={rows.filter((row) => !row.claim && row.status_kind !== 'triage' && row.status_kind !== 'needs_check' && (!isLimited(crew) || crew.teams.includes(row.team)))}
      refused={() => undefined}
      onPick={(id) => {
        choose(false)
        // Never take a claim that somebody made while the menu was open.
        send({ owner: { end_claim: { id, move_to: crew.id, had: null } } }, () => { toast({ text: `${crew.name} has ${id} now.` }) })
      }} />}
    {refused && <p role="alert"><Words>{refused}</Words></p>}
  </>
}
