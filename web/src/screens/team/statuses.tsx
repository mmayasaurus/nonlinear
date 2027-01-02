import { useEffect, useRef, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { StatusMark } from '../../icons/marks.tsx'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import { Menu, MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Opens } from '../../parts/numbers.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { HowMany } from '../../wire/HowMany.ts'
import type { Op } from '../../wire/Op.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useStillSays } from '../panes/still-says.ts'
import { aboutOf, type FromStore } from '../panes/store.ts'
import { counted } from '../said/said.ts'
import { Section } from '../settings/section.tsx'
import { teamSettingsHref } from '../settings/table.ts'
import { MoveGrip, useMoving } from '../table/moving.tsx'
import { hasToShow, meansOf, newKinds, placeAfterDrop } from './kinds.ts'
import { isBeingSaved, NameInPlace } from './name-in-place.tsx'

export interface StatusesProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useField' | 'edit'> {
  team: TeamView
  unused?: readonly number[] | undefined
  onTrash?: (id: number) => void
  onIssues: (status: StatusView) => void
  /** How many issues each has. Nothing until the server has said it. */
  counts: readonly HowMany[] | undefined
  off?: string | undefined
}

/** What is begun of a new status stands under these names among the drafts of its team. */
const NAME = 'new status name'
const KIND = 'new status kind'

const quietly = () => {
  // The window says what was refused, and the list shows what is there.
}

/** The statuses of a team in their order: their names, which of them show, and new ones. */
export function Statuses(props: StatusesProps) {
  const { team, counts, off, edit } = props
  const [isAdding, setAdding] = useState(false)
  const isBegun = textOf(props.useDrafts(aboutOf({ team: team.prefix })), NAME).trim() !== ''
  const { statuses } = team
  const types = new Map<string, StatusView>()
  for (const status of statuses) if (!types.has(status.kind)) types.set(status.kind, status)
  const list = useRef<HTMLDivElement>(null)
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(settling.current)
    },
    [],
  )
  // The list gives the focus to the line that was moved. Until then it is on the mark that shows
  // where the line would go. If that mark goes away only after it, as on a slow Mac, nothing has
  // the focus, and the next key would go nowhere.
  const keepFocus = (status: number) => {
    clearTimeout(settling.current)
    settling.current = setTimeout(() => {
      if (document.activeElement === document.body) list.current?.querySelector<HTMLElement>(`[data-key="${String(status)}"]`)?.focus()
    }, 150)
  }
  const moving = useMoving({
    isDisabled: off !== undefined,
    keys: statuses.map(({ id }) => String(id)),
    nameOf: (key) => statuses.find(({ id }) => id === Number(key))?.name ?? '',
    onMove: ([one], key, dropPosition) => {
      if (one === undefined || off !== undefined) return
      const status = Number(one)
      const place = placeAfterDrop(statuses, status, Number(key), dropPosition)
      if (!place) return
      keepFocus(status)
      edit([{ what: { status }, changes: [{ field: 'position', ...place }] }]).catch(quietly)
    },
  })
  return (
    <>
      <Section name="Statuses" setting="team-statuses" place="team-statuses" bare note="Issues move through these statuses from top to bottom. Renaming or reordering them preserves their behavior.">
        <div className="team-list" ref={list}>
          <GridList
            {...moving}
            {...lettersAreShortcuts}
            aria-label={`Statuses of ${team.name}`}
            items={statuses}
            dependencies={[counts, off, statuses, props.unused]}
          >
            {(status) => <Row key={status.id} {...props} types={types} status={status} issues={counts && (counts.find(({ id }) => id === status.id)?.issues ?? 0)} />}
          </GridList>
          <div className="team-list-more">
            <Button look="quiet" size="medium" icon="plus" off={offToWrite(off)} label={isBegun ? 'Resume draft: add a status' : undefined} onPress={() => { setAdding(true) }}>
              {isBegun ? 'Resume draft' : 'Add a status'}
            </Button>
          </div>
        </div>
        <p className="settings-foot">To do, In progress, Needs a check and Done are always shown. Without them an issue would have nowhere to go.</p>
      </Section>
      {isAdding && <Adding {...props} onClose={() => { setAdding(false) }} />}
    </>
  )
}

function Row({ types, unused, onTrash, onIssues, team, status, issues, off, edit, useField, useUnsaved }: StatusesProps & { types: ReadonlyMap<string, StatusView>; status: StatusView; issues: number | undefined }) {
  const { id, name, kind, hidden } = status
  const needed = hasToShow(status, team.statuses)
  const keep = needed || !team.statuses.some((other) => other.id !== id && other.kind === kind)
    ? 'The team needs another status of this type first.' : off
  const writing = useField({ status: id }, 'name', name)
  const isSaving = isBeingSaved(useUnsaved({ status: id }))
  const [isOpen, setOpen] = useState(false)
  const triages = team.statuses.filter((one) => one.kind === 'triage')
  const triage = (triages.find((one) => !one.hidden) ?? triages[0])?.id
  return (
    <GridListItem id={id} textValue={name} className="team-line">
      <MoveGrip name={name} className="team-grip" />
      <StatusMark kind={kind} silent />
      <span className="team-line-name" data-muted={hidden || undefined}>
        <NameInPlace label={`Name of ${name}`} {...{ name, writing, isOpen, isSaving, off }} onOpen={setOpen} />
      </span>
      <span className="team-line-means">{meansOf(kind)}</span>
      <span className="team-line-count">{issues !== undefined && issues > 0 && (
        <Opens label={`${counted(issues, 'issue')} with ${name}: show the issues`} onPress={() => { onIssues(status) }}>{counted(issues, 'issue')}</Opens>
      )}</span>
      <span className="team-line-shown">
        {needed ? 'Always shown' : id === triage ? (
          // Its one switch is in Planning.
          <TextLink href={teamSettingsHref(team.prefix, 'planning', { setting: 'team-triage' })}>{hidden ? 'Off' : 'On'}<span className="unseen">. Change Triage in Planning</span></TextLink>
        ) : (
          <Switch
            label={`${name} is shown`}
            isSelected={!hidden}
            off={off}
            onChange={(isShown) => {
              edit([{ what: { status: id }, changes: [{ field: 'hidden', from: hidden, to: !isShown }] }]).catch(quietly)
            }}
          >
            {hidden ? 'Hidden' : 'Shown'}
          </Switch>
        )}
      </span>
      <Menu label={name} width={220} button={<IconButton icon="more" label={`More about ${name}`} size={30} iconSize={18} />}>
        <SubMenu label="Change type" off={issues ? 'Move the issues to another status first.' : keep}>
          <MenuSection label="Status type" value={kind} onChange={(to) => {
            if (to !== kind) edit([{ what: { status: id }, changes: [{ field: 'type', from: kind, to }] }]).catch(quietly)
          }}>
            {[...types.values()].map((one) => <MenuItem key={one.kind} id={one.kind} icon={<StatusMark kind={one.kind} silent />}>{one.name}</MenuItem>)}
          </MenuSection>
        </SubMenu>
        {unused?.includes(id) && onTrash && <MenuItem icon="trash" off={keep} onAction={() => { onTrash(id) }}>Move to Trash…</MenuItem>}
      </Menu>
    </GridListItem>
  )
}

function Adding({ team, off, onClose, useSend, useUnsaved, useDrafts }: StatusesProps & { onClose: () => void }) {
  const writing = useDrafts(aboutOf({ team: team.prefix }))
  const sending = useSend()
  const name = textOf(writing, NAME)
  const kind = newKinds.find((one) => one === textOf(writing, KIND)) ?? null
  const choices = newKinds.map((one) => ({
    id: one,
    // As the team calls it, if it has one.
    name: team.statuses.find((status) => status.kind === one)?.name ?? one,
    note: meansOf(one),
    icon: <StatusMark kind={one} silent />,
  }))
  const op: Op | null = kind && { owner: { add_status: { team: team.prefix, name: name.trim(), kind } } }
  const unsaved = useUnsaved()
  // Also if it was sent before this window went and came back.
  const isBusy = sending.isSaving || (op !== null && isOnItsWay(unsaved, op))
  const isStill = useStillSays(JSON.stringify([name, kind]))
  const add = () => {
    if (isBusy || name.trim() === '' || kind === null || op === null || off !== undefined) return
    sending.send(op, () => {
      const isSame = isStill()
      writing.putAway(NAME, name)
      writing.putAway(KIND, kind)
      if (isSame) onClose()
    })
  }
  return (
    <Dialog
      title="Add a status"
      width={500}
      isOpen
      onClose={onClose}
      note="It gets the same mark, and stands right after it."
      actions={
        <>
          <Button onPress={onClose}>{isBusy ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={name.trim() === '' || kind === null} isPending={isBusy} off={off} onPress={add}>Add status</Button>
        </>
      }
    >
      <div className="team-new">
        <div
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            add()
          }}
        >
          <Field
            label="Name"
            autoFocus
            off={whileAway(off)}
            value={name}
            onChange={(text) => {
              letGoOfNo(sending)
              writing.write(NAME, text)
            }}
          />
        </div>
        <Choices
          label="Status type"
          look="lines"
          choices={choices}
          value={kind}
          onChange={(to) => {
            letGoOfNo(sending)
            writing.write(KIND, to)
          }}
        />
        <Refused what="Not added." isKept>{sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
