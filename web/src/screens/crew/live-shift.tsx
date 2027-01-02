import { planRef, runningAs } from './words.ts'
import { useState } from 'react'
import { useAnswer, useNotNow, useBasics, useDrafts, useSend } from '../../store/hooks.tsx'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { crewNowOf, GiveIssue } from '../issue/holder.tsx'
import { useGive } from '../issue/live-give.ts'
import type { NearlyUsed, PauseView } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { useChoice } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { limitOf } from '../usage/from-server.ts'
import { AgentTalk } from './agent-talk.tsx'
import type { CrewPageProps } from './crew-page.tsx'
import { CrewScreen } from './head.tsx'
import { ACCOUNTS, byCrew, byWork, CREW, useAskedEvery } from './live-asks.ts'
import { useStopAll } from './live-stop.tsx'
import { usePauses } from './live-pause.tsx'
import type { GiveControl } from './nearly.tsx'
import { No } from './no.tsx'
import { changedTalk } from './talk-numbers.ts'
import { agentNow, isPaused } from './there.ts'
import { WhoIsThere } from './who-is-there.tsx'

const TALK = { window: 'crew_talk' } as const
const back = '/crew'

function proposal(row: IssueRow, members: readonly CrewMember[], accounts: CrewPageProps['accounts'], pauses: readonly PauseView[], now: number): NearlyUsed['could'] {
  if (pauses.some(({ what, until }) => (until === null || until > now) && typeof what === 'object' &&
    (('team' in what && what.team === row.team) || ('project' in what && what.project === row.project)))) return null
  for (const member of members) {
    const { crew, work, plan } = member
    if (!crew.on_shift || work.has.length || work.checks.length || work.waiting_on_you || isPaused(member, pauses, now)) continue
    if (!plan || !('fine' in plan.left) || plan.left.fine.costs_money || !crewNowOf([crew], members, row.team).length) continue
    const account = accounts.find((one) => one.label === plan.account)
    if (!account || account.own_key || account.signed_in !== 'plan') continue
    const { name, used } = limitOf(plan.left.fine)
    if (used !== null) return { crew: crew.id, allowance: name, used }
  }
  return null
}

export function LiveShift(props: CrewPageProps) {
  const { members, accounts, off } = props
  const { projects, teams, crew } = useBasics()
  const { answer, problem } = useAnswer(TALK, { parts: ['crew', 'rooms'] })
  useAskedEvery(TALK, 60_000)
  const [page] = useChoice('talk', '', ['', 'change'])
  const writing = useDrafts('crew')
  const undoing = useUndoing()
  const saving = useSend(undoing.sent)
  const { pauses, resume, id, saving: resuming, problem: pauseProblem } = usePauses()
  const { lines, ...stop } = useStopAll(off)
  const move = useGive()
  const now = useNow()
  const [left, leave] = useState<string[]>([])
  if (page === 'change') {
    if (!answer) return <CrewScreen page="crew" isLoading={!problem}>{problem && <No>{problem}</No>}</CrewScreen>
    const { settings: from, heard } = answer
    return <AgentTalk crew={crew} view={{ ...from, heard }} backHref={back} writing={writing} saving={saving}
      off={off ?? (saving.isSaving ? 'Saving…' : undefined)}
      onChange={(change, then) => {
        const to = changedTalk(from, change)
        saving.send({ window: { set_crew_talk: { from, to } } }, (events) => {
          undoing.changed('Changed how agents talk.', events ?? [], [])
          then?.()
        })
      }} />
  }
  const held = new Map(members.flatMap(({ work }) => work.has.map((row) => [row.id, row] as const)))
  const give: GiveControl = (id, label, proposed) => {
    const row = held.get(id)
    const team = teams.find((one) => one.prefix === row?.team)
    if (!row?.claim || !team) return null
    return <GiveIssue row={row} crew={crewNowOf(crew, members, row.team)} statuses={team.statuses} onGive={move}
      off={off} label={label} {...(proposed && { proposed })} />
  }
  const key = (one: NearlyUsed) => JSON.stringify([one.account, one.allowance, one.full_again, one.has.issue, held.get(one.has.issue)?.claim?.since])
  const nearly = members.flatMap(({ crew, work, plan }): NearlyUsed[] => {
    if (!plan || !('nearly' in plan.left)) return []
    const { account } = plan
    const { name, used, runs_out, full_again } = limitOf(plan.left.nearly)
    if (used === null) return []
    return work.has.map((row) => ({
      account, allowance: name, used, runs_out, full_again,
      has: { crew: crew.id, issue: row.id, title: row.title },
      could: proposal(row, members, accounts, pauses, now),
    }))
  }).filter((one) => !left.includes(key(one)))
  return <WhoIsThere {...props} projects={projects} teams={teams} there={members.map((one) => agentNow(one, projects))}
    {...stop} paused={<>{lines}{pauseProblem && <No>{pauseProblem}</No>}{problem && <No>{problem}</No>}</>}
    pauses={pauses} onGoOn={resume} goingOn={{ [id]: resuming }}
    give={give} nearly={nearly} onLeave={(one) => { leave([...left, key(one)]) }}
    {...(answer && { talk: answer.settings.talk, talkHref: `${back}?talk=change` })} />
}

/** Offer the same handoff as Crew, only for issues that can move now. */
export function AccountHandoff({ account }: { account: string }) {
  const { crew, teams } = useBasics()
  const { answer: members = [] } = useAnswer(CREW, byWork)
  const { answer } = useAnswer(ACCOUNTS, byCrew)
  const { pauses } = usePauses()
  const now = useNow()
  const move = useGive()
  const off = useNotNow()
  const accounts = answer?.accounts ?? []
  const from = accounts.find((one) => planRef(one.program, one.id) === account)
  if (!from) return null
  return members.flatMap((member) => runningAs(member).account !== from.label ? [] : member.work.has.map((row) => {
    const could = proposal(row, members, accounts.filter((a) => a !== from), pauses, now)
    const other = could && crew.find((one) => one.id === could.crew)
    const team = teams.find((one) => one.prefix === row.team)
    if (!other || !team || !row.claim) return null
    return <GiveIssue key={row.id} row={row} crew={crewNowOf(crew, members, row.team)} statuses={team.statuses} onGive={move}
      off={off} label={`Give ${row.id} to ${other.name}…`} proposed={other.name} />
  }))
}
