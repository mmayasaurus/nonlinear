import type { ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { flagKind, FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { Portrait } from '../../../icons/portraits.tsx'
import { Lasting, useClock, When } from '../../../parts/ago.tsx'
import { Empty } from '../../../parts/empty.tsx'
import { Leads } from '../../../parts/link.tsx'
import { Title } from '../../../parts/title.tsx'
import { Words } from '../../../parts/long-words.tsx'
import type { PullSaid } from '../../../screens/crew/types.ts'
import type { FromStore } from '../../../screens/panes/store.ts'
import { LostAmongAll } from '../../../screens/waiting/lost.tsx'
import { doingNow } from '../../../screens/crew/words.ts'
import type { Color } from '../../../theme/palettes.ts'
import type { CrewMember } from '../../../wire/CrewMember.ts'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import type { PullMark } from '../../../wire/PullMark.ts'
import type { ProjectView } from '../../../wire/ProjectView.ts'
import type { Around } from '../../around.ts'
import { Groups, Place } from '../../parts/screen.tsx'
import { agentOf, issueOfComment } from './drafts.ts'
import { pullSaid } from './pull.ts'
import '../waiting/waiting.css'
import './crew.css'

export interface CrewProps extends Pick<FromStore, 'useAllDrafts' | 'write'> {
  around: Around
  members: readonly CrewMember[]
  /** What GitHub says about a pull request. Without it only how far along it is shows. */
  saidOf?: ((pull: PullMark) => PullSaid | undefined) | undefined
  /** Who leads them. */
  projects: readonly Pick<ProjectView, 'name' | 'lead' | 'state'>[]
}

/** What somebody does now, in a word or two, and in which color. */
export function doingSaid({ crew, work, on_shift, last_heard }: CrewMember, projects: CrewProps['projects']): { says: ReactNode; color: Color; needsYou: boolean } {
  const now = doingNow(work, on_shift)
  if (!on_shift) return { says: last_heard === null ? 'Hasn’t signed on yet' : <>Since <When at={last_heard} /></>, color: 'mut', needsYou: false }
  if (now.word === 'Waiting on you') return { says: 'Asks you something', color: 'ask', needsYou: true }
  if (now.word === 'Quiet' && last_heard !== null) return { says: <>Quiet for <Lasting since={quietSince(work.has) ?? last_heard} /></>, color: 'prog', needsYou: false }
  const [leads] = projects.filter(({ lead, state }) => lead === crew.name && state === 'started')
  if (now.words === 'Has nothing now') return { says: leads ? <>Leading <Words>{leads.name}</Words></> : now.words, color: 'mut', needsYou: false }
  return { says: now.word, color: now.color === 'ink' ? 'mut' : now.color, needsYou: now.color === 'stuck' }
}
const quietSince = (rows: readonly IssueRow[]) => rows.find(({ flags }) => flags.some((flag) => flagKind(flag) === 'running_quiet'))?.claim?.last_heard

/** The issue that says the most about somebody: the one that is stuck, or else what they have. */
const mainOf = ({ work: { has, checks } }: CrewMember) => has.find(({ flags }) => flags.includes('stuck')) ?? has[0] ?? checks[0]

/** The crew: who is at work, and what each one has. Whoever needs the owner stands first. */
export function Crew({ around, members, saidOf, projects, useAllDrafts, write }: CrewProps) {
  /** Where words were written whose agent isn't in the crew any more. */
  const gone = (about: string, name: string) => {
    const [agent, issue] = [agentOf(about), issueOfComment(name)]
    return agent === null || issue === null || members.some(({ crew }) => crew.id === agent) ? null : `to an agent that isn’t in the crew any more, about ${issue}`
  }
  const here = members.filter(({ on_shift }) => on_shift)
  const groups = [
    { id: 'needs_you', name: 'Needs you', all: here.filter((one) => doingSaid(one, projects).needsYou) },
    { id: 'at_work', name: 'At work', all: here.filter((one) => !doingSaid(one, projects).needsYou) },
    { id: 'off_shift', name: 'Not on shift', all: members.filter(({ on_shift }) => !on_shift) },
  ].filter(({ all }) => all.length > 0)
  return (
    <Place name="Crew" tab="crew" around={around}>
      {groups.length === 0 && (
        <div className="nothing-waits"><Empty icon="crew" title="Nobody is in the crew yet">You add agents on your Mac, under Crew and accounts.</Empty></div>
      )}
      {groups.length > 0 && (
        <Groups
          className="rows"
          groups={groups.map(({ id, name, all }) => ({ id, name, rows: all.map((one) => ({ key: one.crew.id, row: <Member one={one} href={around.to.agent(one.crew.id)} saidOf={saidOf} projects={projects} /> })) }))}
        />
      )}
      <LostAmongAll useAllDrafts={useAllDrafts} write={write} gone={gone} />
    </Place>
  )
}

/** How long ago somebody was heard from, as short as it goes: "now", "2 min". */
function Heard({ at }: { at: number }) {
  const isNow = useClock((now) => Math.abs(now - at) < 60_000)
  return isNow ? 'now' : <Lasting since={at} />
}

function Member({ one, href, saidOf, projects }: { one: CrewMember; href: string } & Pick<CrewProps, 'saidOf' | 'projects'>) {
  const { crew, on_shift, last_heard } = one
  const { says, color } = doingSaid(one, projects)
  const row = mainOf(one)
  const [pull] = row?.pulls ?? []
  return (
    <Leads href={href} className="row row-top member">
      <Portrait name={crew.name} face={crew.portrait} size={42} silent />
      <span className="row-words">
        <span className="member-first">
          <strong><Words>{crew.name}</Words></strong>
          <span className="member-does" data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}>{says}</span>
          {on_shift && last_heard !== null && <span className="row-when"><Heard at={last_heard} /></span>}
        </span>
        {row && (
          <span className="member-line">
            <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={20} silent />
            <span className="member-words"><Title lines={1}>{`${row.id}, ${row.title}`}</Title></span>
          </span>
        )}
        {row?.outside && <FromOutside />}
        {pull && <PullLine pull={pull} said={saidOf?.(pull)} />}
      </span>
    </Leads>
  )
}

function PullLine({ pull, said }: { pull: PullMark; said: PullSaid | undefined }) {
  const { words, loud } = pullSaid(pull, said)
  return (
    <span className="member-line small">
      <span className="member-pull"><Icon name="pr" size={18} color={pull.state === 'merged' ? 'done' : pull.state === 'open' ? 'rev' : 'mut'} /></span>
      <span className="member-words">Pull request {pull.number}, <span data-loud={loud && true} style={{ color: `var(--${loud ?? 'mut'})` }}>{words}</span></span>
    </span>
  )
}
