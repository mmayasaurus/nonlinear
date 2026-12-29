import { useEffect, useRef, useState } from 'react'
import { Button as Grip } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { StatusMark } from '../../icons/marks.tsx'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { lettersAreShortcuts } from '../../parts/lines.ts'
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
import { hasToShow, meansOf, newKinds, placeAfterDrop } from './kinds.ts'
import { isBeingSaved, NameInPlace } from './name-in-place.tsx'

export interface StatusesProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useField' | 'edit'> {
  team: TeamView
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
  const { dragAndDropHooks } = useDragAndDrop({
    isDisabled: off !== undefined,
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': statuses.find(({ id }) => id === key)?.name ?? '' })),
    onReorder: ({ keys, target: { key, dropPosition } }) => {
      const [one] = keys
      if (dropPosition === 'on' || one === undefined || off !== undefined) return
      const status = Number(one)
      const place = placeAfterDrop(statuses, status, Number(key), dropPosition)
      if (!place) return
      keepFocus(status)
      edit([{ what: { status }, changes: [{ field: 'position', ...place }] }]).catch(quietly)
    },
  })
  return (
    <div className="settings" data-place="team-statuses">
      <div>
        <p className="settings-intro">An issue moves through these from top to bottom. Give them any name and any order you like: what happens in each one stays the same.</p>
        <div className="team-list">
          <GridList
            ref={list}
            {...lettersAreShortcuts}
            aria-label={`Statuses of ${team.name}`}
            items={statuses}
            dependencies={[counts, off, statuses]}
            keyboardNavigationBehavior="tab"
            dragAndDropHooks={dragAndDropHooks}
          >
            {(status) => <Row key={status.id} {...props} status={status} issues={counts && (counts.find(({ id }) => id === status.id)?.issues ?? 0)} />}
          </GridList>
          <div className="team-list-more">
            <Button look="quiet" size="medium" icon="plus" off={offToWrite(off)} label={isBegun ? 'Go on writing: add a status' : undefined} onPress={() => { setAdding(true) }}>
              {isBegun ? 'Go on writing' : 'Add a status'}
            </Button>
          </div>
        </div>
        <p className="settings-foot">To do, In progress, Needs a check and Done are always shown. Without them an issue would have nowhere to go.</p>
      </div>
      {isAdding && <Adding {...props} onClose={() => { setAdding(false) }} />}
    </div>
  )
}

function Row({ team, status, issues, off, edit, useField, useUnsaved }: StatusesProps & { status: StatusView; issues: number | undefined }) {
  const { id, name, kind, hidden } = status
  const writing = useField({ status: id }, 'name', name)
  const isSaving = isBeingSaved(useUnsaved({ status: id }))
  const [isOpen, setOpen] = useState(false)
  return (
    <GridListItem id={id} textValue={name} className="team-line">
      <Grip slot="drag" className="team-grip" aria-label={`Move ${name}`}>
        <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
          {[2, 8].flatMap((x) => [3, 8, 13].map((y) => <circle key={`${String(x)} ${String(y)}`} cx={x} cy={y} r="1.3" />))}
        </svg>
      </Grip>
      <StatusMark kind={kind} silent />
      <span className="team-line-name" data-muted={hidden || undefined}>
        <NameInPlace label={`Name of ${name}`} {...{ name, writing, isOpen, isSaving, off }} onOpen={setOpen} />
      </span>
      <span className="team-line-means">{meansOf(kind)}</span>
      <span className="team-line-count">{issues !== undefined && issues > 0 && counted(issues, 'issue')}</span>
      <span className="team-line-shown">
        {hasToShow(status, team.statuses) ? 'Always shown' : (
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
          <Button look="primary" isDisabled={name.trim() === '' || kind === null} isPending={isBusy} off={off} onPress={add}>Add it</Button>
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
          label="It works like"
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
