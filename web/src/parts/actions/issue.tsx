import { useAskOpinions } from '../../screens/opinions/asking.ts'
import { capsFor } from '../../keys.ts'
import { scaleOf } from '../../screens/estimates/scale.ts'
import { ChangeMenu, rowChanges } from '../../screens/issues/change-menu.tsx'
import { use } from 'react'
import { priorities } from '../../icons/marks.tsx'
import { useStore } from '../../store/hooks.tsx'
import { newIssuesOf } from '../../screens/new/filing.ts'
import { Around } from '../../screens/shell/around.ts'
import { entryNow, useGo } from '../../screens/shell/router.tsx'
import { toast } from '../toast.tsx'
import { issueCopies } from '../../screens/copying.ts'
import type { IssueMenuProps } from '../../screens/issue/menu.tsx'
import { addressOf } from '../../screens/shell/screen.ts'
import { Keys } from '../keys.tsx'
import { MenuItem, MenuRule, MenuSection, SubMenu } from '../menu.tsx'
import { WithDestinations } from './actions.tsx'

export function IssueLines({ id, history, isFlagged, onFlag, onSnooze, onWake, off, onSaveTemplate, onMoveTeam, onCopyMarkdown, onCopyBrief, onCopyBranch, asksTrash, onTrash, row, save }: IssueMenuProps & { save: () => void }) {
  const ask = useAskOpinions()
  const canDraft = use(Around)?.isBuilt('/new')
  const ids = row?.ids ?? [id]
  const several = ids.length > 1
  const fields = row && rowChanges(row.rows, row.known, 'menu')
  const changes = (main: boolean) => row && fields?.filter(({ what }) => (what === 'status' || what === 'priority') === main)
    .map(({ what, name, icon, caps }) => (
      <ChangeMenu key={what} anchor={row.anchor} returnTo={row.returnTo} off={off} known={row.known} rows={row.rows}
        what={what} submenu={{ name, icon, ...(row.caps && caps && { caps }) }} />
    ))
  const showHistory = history !== null && <MenuItem icon="away" href={history}>Show history</MenuItem>
  const move = onMoveTeam && <MenuItem icon="folder" off={off} onAction={onMoveTeam}>
    Move to another team…
  </MenuItem>
  const copies = <>
    {issueCopies(ids).slice(several ? 0 : 1).map(({ id, words, icon, onDo }) => <MenuItem key={id} icon={icon} onAction={onDo}>{words}</MenuItem>)}
    {onCopyMarkdown && <MenuItem icon="docs" onAction={onCopyMarkdown}>Copy as Markdown</MenuItem>}
    {onCopyBrief && <MenuItem icon="docs" onAction={onCopyBrief}>Copy brief</MenuItem>}
    {onCopyBranch && <MenuItem icon="pr" onAction={onCopyBranch}>Copy branch name</MenuItem>}
  </>
  return <WithDestinations page={!row} href={several ? undefined : row?.href ?? addressOf('/issue/:issue', { issue: id })}>
    {row && <MenuSection title={several ? `${String(ids.length)} selected` : id}>
      {changes(true)}
      <SubMenu icon="write" label="Change">
        {changes(false)}
        <MenuItem icon="calendar" off={off} onAction={row.due}>Due date…</MenuItem>
        {scaleOf(row.known, row.rows[0]?.team) && row.rows.every(({ team }) => team === row.rows[0]?.team) && (
          <MenuItem icon="number" off={off} right={row.caps && <Keys press={capsFor('estimate')} silent />} onAction={row.estimate}>Estimate…</MenuItem>
        )}
        {move}
      </SubMenu>
      {!several && (row.onOpen || row.onPreview || history) && <SubMenu label="View" icon="window">
        {row.onOpen && <MenuItem icon="todo" right={<Keys press={capsFor('open')} silent />} onAction={() => { row.onOpen?.(id) }}>Open</MenuItem>}
        {row.onPreview && <MenuItem icon="window" right={<Keys press={capsFor('look')} silent />} onAction={() => { row.onPreview?.(id) }}>Preview issue</MenuItem>}
        {showHistory}
      </SubMenu>}
    </MenuSection>}
    <MenuItem icon="flag" off={off} onAction={() => { onFlag(!isFlagged) }}>
      {isFlagged ? 'Remove flag' : several ? 'Flag selected issues' : 'Flag issue'}
    </MenuItem>
    {onWake ? (
      <MenuItem icon="moon" off={off} onAction={onWake}>Unsnooze</MenuItem>
    ) : onSnooze && (
      <MenuItem icon="moon" off={off} right={(!row || row.snoozeKey) && <Keys press={['H']} />} onAction={onSnooze}>Snooze…</MenuItem>
    )}
    {!row && showHistory}
    {!several && canDraft && <Duplicate id={id} off={off} />}
    {!several && ask && <MenuItem icon="comment" off={off} onAction={() => { ask({ id }) }}>Ask for opinions…</MenuItem>}
    {onSaveTemplate && <MenuItem icon="mine" off={off} onAction={save}>Save as a template…</MenuItem>}
    <MenuRule />
    <SubMenu icon="docs" label="Copy" width={230}>{copies}</SubMenu>
    {!row && move}
    {onTrash && <MenuRule />}
    {onTrash && <MenuItem icon="trash" off={off} onAction={onTrash}>
      {several || asksTrash ? 'Move to Trash…' : 'Move to Trash'}
    </MenuItem>}
  </WithDestinations>
}

/** Start a draft. Claims, work already done and attachments stay with the original. */
function Duplicate({ id, off }: { id: string; off: string | undefined }) {
  const store = useStore()
  const go = useGo()
  return <MenuItem icon="plus" off={off} note="Copy the title and description into a new draft" onAction={() => {
    const data = store.whichData()
    const from = entryNow()
    store.call({ view: { id } }).then((issue) => {
      if (data !== store.whichData() || entryNow() !== from) return
      const priority = priorities.find((level) => level === issue.priority) ?? 0
      const { team, project, parent } = issue
      newIssuesOf(store).begin(issue.title, { team, project, parent, priority }, issue.description)
      go.to('/new')
    }).catch((why: unknown) => {
      toast({ text: 'Couldn’t start a draft.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }}>Duplicate…</MenuItem>
}
