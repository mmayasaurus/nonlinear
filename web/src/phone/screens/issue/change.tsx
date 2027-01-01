import { useEffectEvent, useLayoutEffect, useState, type ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { PriorityMark, priorities, priorityName, StatusMark } from '../../../icons/marks.tsx'
import { dayInWords, useClock } from '../../../parts/ago.tsx'
import { dayAt } from '../../../parts/days.ts'
import { restKeys, useFocusBack, type ReturnTo } from '../../../parts/hanging.ts'
import { Words } from '../../../parts/long-words.tsx'
import { afterTheEnd } from '../../../screens/issue/end-claim.tsx'
import type { Choices } from '../../../screens/issue/props.ts'
import { labelChoices, projectChoices } from '../../../screens/issues/choices.tsx'
import { labelInFull, pickedLabels } from '../../../screens/issues/edits.ts'
import { nothingKnown } from '../../../screens/issues/view.ts'
import type { IssueView } from '../../../wire/IssueView.ts'
import { Due } from '../../parts/due.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Pick, type Choice } from '../../parts/pick.tsx'
import { Big, Line } from '../../parts/press.tsx'
import { Small } from '../../parts/screen.tsx'
import { Sheet } from '../../parts/sheet.tsx'

/** How much one hears of an issue. It counts for the Mac and for every phone. */
export type Hears = 'everything' | 'needs_me' | 'nothing'
const hears: readonly (Choice & { id: Hears })[] = [
  { id: 'everything', name: 'Everything', note: 'Every comment, handoff and completion.' },
  { id: 'needs_me', name: 'When I’m needed', note: 'When someone asks you a question, gets stuck or needs your review.' },
  { id: 'nothing', name: 'Nothing', note: 'You’ll still get questions and review requests.' },
]

/** What the owner picked. What was shown there goes along by whoever sends it. */
export type IssueChange =
  | { is: 'status'; to: number }
  | { is: 'priority'; to: number }
  | { is: 'due'; to: string | null }
  | { is: 'labels'; to: number[] }
  | { is: 'project'; to: number | null }
  | { is: 'tell'; to: Hears }
  /** `whose`: the claim that was shown. If somebody else has the issue by then, nothing ends. */
  | { is: 'end_claim'; whose: string; since: number }
  | { is: 'trash' }

export type ChangePage = 'menu' | 'status' | 'priority' | 'due' | 'labels' | 'project' | 'tell' | 'end' | 'trash'

const titles: Record<Exclude<ChangePage, 'menu' | 'end' | 'trash'>, string> = {
  status: 'Status', priority: 'Priority', due: 'Due', labels: 'Labels', project: 'Project', tell: 'Notifications',
}

export interface IssueActions {
  issue: Pick<IssueView, 'id' | 'title' | 'status' | 'status_kind' | 'priority' | 'due_on' | 'labels' | 'project' | 'claim'>
  choices: Choices
  tell: Hears
  onChange: (change: IssueChange) => void
}

interface ChangeSheetProps extends IssueActions {
  /** What is open. `null`: nothing. A press on a value opens its own page at once. */
  page: ChangePage | null
  onPage: (page: ChangePage | null) => void
  returnTo?: ReturnTo
  children?: ReactNode
}

/** What one can do with an issue. Each choice counts at once, and two are asked about first. */
export function ChangeSheet({ issue, choices, tell, page, onPage, onChange, returnTo: opener, children }: ChangeSheetProps) {
  const [isFromMenu, setFromMenu] = useState(false)
  const today = useClock(dayAt)
  // Each page is a sheet of its own. Whichever is closed, the focus goes to what opened the first.
  const had = useFocusBack(page !== null, opener)
  const returnTo = () => had({ defaultTarget: null })
  const close = () => { setFromMenu(false); onPage(null) }
  const go = (to: ChangePage) => { setFromMenu(true); onPage(to) }
  /** Whose claim the question is about: the one that was there when it was asked. */
  const [asked, setAsked] = useState<IssueView['claim']>(null)
  const pick = (change: IssueChange) => { onChange(change); close() }
  const { id, claim } = issue
  // As on the Mac: if somebody else has the issue by now, or nobody, the question goes and doesn't
  // come back, or a press would end another one's claim.
  const [past, setPast] = useState(0)
  if (asked && (asked.crew !== claim?.crew || asked.since !== claim.since)) {
    setAsked(null)
    if (page === 'end') { setPast(past + 1); setFromMenu(false) }
  }
  const giveUp = useEffectEvent(() => { onPage(null) })
  useLayoutEffect(() => {
    if (past === 0) return
    // Somebody may be pressing a key for what was asked.
    restKeys()
    giveUp()
  }, [past])
  const status = choices.statuses.find(({ name }) => name === issue.status)
  const project = choices.projects.find(({ id: one }) => one === issue.project)
  const labels = choices.labels.filter((one) => issue.labels.includes(labelInFull(one))).map((one) => one.id)
  const back = isFromMenu ? { name: id, onPress: () => { onPage('menu') } } : undefined

  if (page === 'menu') {
    return (
      <Sheet key="menu" title={issue.title} about={id} isOpen onClose={close} returnTo={returnTo}>
        <ul className="lines">
          {children}
          <li><Line icon={<StatusMark kind={issue.status_kind} size={23} silent />} now={issue.status} onPress={() => { go('status') }}>Status</Line></li>
          <li><Line icon={<PriorityMark level={issue.priority} size={22} silent />} now={priorityName(issue.priority)} onPress={() => { go('priority') }}>Priority</Line></li>
          <li><Line icon="calendar" now={issue.due_on === null ? 'No date' : dayInWords(issue.due_on, today, 'plain')} onPress={() => { go('due') }}>Due</Line></li>
          <li><Line icon="tag" now={issue.labels.length === 0 ? 'None' : issue.labels.join(', ')} onPress={() => { go('labels') }}>Labels</Line></li>
          <li><Line icon="inbox" now={hears.find((one) => one.id === tell)?.name} onPress={() => { go('tell') }}>Notifications</Line></li>
          {claim && <li><Goes><Line icon="crew" onPress={() => { setAsked(claim); go('end') }}>{`End ${claim.crew}’s claim…`}</Line></Goes></li>}
          <li><Line icon="trash" tone="stuck" onPress={() => { go('trash') }}>Move to Trash…</Line></li>
        </ul>
      </Sheet>
    )
  }
  if (page === 'end' && claim && asked) {
    return (
      <Sheet
        key="end"
        title={`End ${claim.crew}’s claim?`}
        about={id}
        isOpen
        onClose={close}
        returnTo={returnTo}
        close={null}
        role="alertdialog"
        foot={
          <>
            <Big look="danger" onPress={() => { pick({ is: 'end_claim', whose: claim.crew, since: claim.since }) }}>End claim</Big>
            <Big onPress={close}>Keep claim</Big>
          </>
        }
      >
        <p className="between-text"><Words>{`${afterTheEnd({ crew: claim.crew, kind: claim.kind, status: issue.status, statusKind: issue.status_kind }, choices.statuses)} ${claim.crew} is told at its next step.`}</Words></p>
      </Sheet>
    )
  }
  if (page === 'trash') {
    return (
      <Sheet
        key="trash"
        title={`Move ${id} to Trash?`}
        isOpen
        onClose={close}
        returnTo={returnTo}
        close={null}
        role="alertdialog"
        foot={
          <>
            <Big look="danger" onPress={() => { pick({ is: 'trash' }) }}>Move to Trash</Big>
            <Big onPress={close}>Keep it</Big>
          </>
        }
      >
        {claim && <p className="between-text"><Words>{`This ends ${claim.crew}’s claim. ${claim.crew} will be notified at its next step.`}</Words></p>}
        <Small>You can restore this issue from Trash on your Mac.</Small>
      </Sheet>
    )
  }
  if (page === null || page === 'end') return null
  return (
    <Sheet key={page} title={titles[page]} about={isFromMenu ? undefined : id} isOpen onClose={close} returnTo={returnTo} close={page === 'labels' ? 'Done' : 'Close'} back={back}>
      {page === 'status' && (
        <Pick
          label="Status"
          choices={choices.statuses.filter(({ hidden }) => !hidden).map((one) => ({ id: String(one.id), name: one.name, icon: <StatusMark kind={one.kind} size={22} silent /> }))}
          value={status ? [String(status.id)] : []}
          onPick={(to, isOn) => { if (isOn) pick({ is: 'status', to: Number(to) }); else close() }}
        />
      )}
      {page === 'priority' && (
        <Pick
          label="Priority"
          choices={priorityChoices}
          value={[String(issue.priority)]}
          onPick={(to, isOn) => { if (isOn) pick({ is: 'priority', to: Number(to) }); else close() }}
        />
      )}
      {page === 'due' && <Due value={issue.due_on} onPick={(to) => { pick({ is: 'due', to }) }} />}
      {page === 'labels' && (
        <Pick
          label="Labels"
          several
          choices={labelChoices({ ...nothingKnown, labels: [...choices.labels] })}
          value={labels.map(String)}
          onPick={(to, isOn) => {
            const now = isOn ? [...labels, Number(to)] : labels.filter((one) => one !== Number(to))
            onChange({ is: 'labels', to: pickedLabels(choices.labels, now, labels) })
          }}
        />
      )}
      {page === 'project' && (
        <Pick
          label="Project"
          choices={projectLines(choices.projects)}
          value={[project ? String(project.id) : NONE]}
          onPick={(to, isOn) => { if (isOn) pick({ is: 'project', to: to === NONE ? null : Number(to) }); else close() }}
        />
      )}
      {page === 'tell' && (
        <>
          <Pick label="Notifications" choices={hears} value={[tell]} onPick={(to, isOn) => { if (isOn) pick({ is: 'tell', to: to as Hears }); else close() }} />
          <Small>This applies to your Mac and phones. Issues inherit project settings unless you choose otherwise.</Small>
        </>
      )}
    </Sheet>
  )
}

export const NONE = 'none'
export const priorityChoices: readonly Choice[] = priorities.map((level) => ({ id: String(level), name: priorityName(level), icon: <PriorityMark level={level} size={21} silent /> }))
export function projectLines(projects: Choices['projects']): Choice[] {
  return [...projectChoices({ ...nothingKnown, projects: [...projects] }).map(({ id, name, icon }) => ({ id, name, icon })), { id: NONE, name: 'No project', icon: <Icon name="blocked" size={21} color="mut" /> }]
}
