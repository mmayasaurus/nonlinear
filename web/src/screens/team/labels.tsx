import { activeScreen } from '../../parts/panes/active.ts'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { colorName, LabelDot } from '../../icons/marks.tsx'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { Swatches } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { useWindowed, Windowed } from '../../parts/windowed.tsx'
import type { useLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { Opens } from '../../parts/numbers.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { InSettings } from '../../wire/InSettings.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { Op } from '../../wire/Op.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useStillSays } from '../panes/still-says.ts'
import { aboutOf, type FromStore } from '../panes/store.ts'
import { markColors } from '../project/pieces.tsx'
import { counted } from '../said/said.ts'
import { Section } from '../settings/section.tsx'
import { nameDraft } from './gone.ts'
import { groupsOf, renamedGroup, type LabelGroup } from './label-groups.ts'
import { isBeingSaved, NameInPlace } from './name-in-place.tsx'

export type LabelLines = Pick<ReturnType<typeof useLines>, 'focusOn' | 'returnTo'>

export interface LabelsProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useField' | 'edit'> {
  team: TeamView
  onIssues: (label: LabelView) => void
  /** Those of the team, and those of every team. */
  labels: readonly LabelView[]
  /** How many issues each has, and which one means that the owner looks. Nothing until the
      server has said it. */
  counts: InSettings | undefined
  /** Opens the question which other label it is joined with. */
  onJoin: (label: LabelView) => void
  /** Asks first. */
  onTrash: (label: LabelView) => void
  off?: string | undefined
}

/** What is begun of a new label stands under these names among the drafts of its team. */
const NAME = 'new label name'
const COLOR = 'new label color'
const GROUP = 'new label group'

const quietly = () => {
  // The window says what was refused, and the list shows what is there.
}

/** The labels of a team in their groups: names, colors, groups, and new ones. */
export function Labels(props: LabelsProps & { virtual: RefObject<LabelLines | null> }) {
  const { team, labels, off, virtual } = props
  const [adding, setAdding] = useState<'label' | 'group' | null>(null)
  const groups = useMemo(() => groupsOf(labels), [labels])
  const lines = useMemo(() => groups.flatMap((group): (LabelGroup | LabelView)[] => [group, ...group.labels]), [groups])
  const { long, list } = useWindowed(lines.length)
  const groupsRef = useRef(groups)
  // A virtual row can go out of sight while its dialog is open. The draft
  // belongs to the old name, even if another window changes the group.
  const [naming, setNaming] = useState<{ name: string; key: string } | null>(null)
  const named = naming === null ? undefined : groups.find((group) => group.name === naming.name && keyOf(group) === naming.key)
  if (naming !== null && !named) setNaming(null)
  const renamed = useRef<{ to: string } | null>(null)
  useLayoutEffect(() => {
    groupsRef.current = groups
    const to = renamed.current?.to
    if (to === undefined) return
    const group = groups.find(({ name }) => name === to)
    if (!group) return
    const has = document.activeElement
    if (has !== document.body && has?.tagName !== 'MAIN') return
    const button = buttonOf(to)
    if (button) button.focus()
    else virtual.current?.focusOn(keyOf(group))
  }, [groups, virtual])
  const counts = useMemo(() => new Map(props.counts?.labels.map(({ id, issues }) => [id, issues])), [props.counts])
  const checked = useMemo(() => new Set(props.counts?.owner_checks), [props.counts])
  const details = (label: LabelView) => {
    const isOwnLook = checked.has(label.id)
    const issues = counts.get(label.id) ?? 0
    const note = isOwnLook ? 'Only you can say that such an issue is done' : label.team === null ? 'For every team' : ''
    return { isOwnLook, issues, note }
  }
  const said = (line: LabelGroup | LabelView) => {
    if ('labels' in line) {
      if (line.name === null) return 'Ungrouped'
      return `Group ${line.name}. Only one of these on an issue${scopeOf(line, team)}, ${line.pickOne ? 'on' : 'off'}`
    }
    const { issues, note } = details(line)
    return [`Label ${line.name}`, line.group, note, issues > 0 && counted(issues, 'issue')].filter(Boolean).join('. ')
  }
  const draw = (line: LabelGroup | LabelView, Tag: 'div' | 'li') => 'labels' in line
    ? <Group key={keyOf(line)} {...props} group={line} Tag={Tag} onName={(name) => {
        renamed.current = null
        setNaming({ name, key: keyOf(line) })
      }} />
    : <Row key={line.id} {...props} {...details(line)} groups={groups} label={line} Tag={Tag} />
  const begun = props.useDrafts(aboutOf({ team: team.prefix }))
  const isGroupBegun = isNewGroup(textOf(begun, GROUP), groups)
  const isLabelBegun = !isGroupBegun && textOf(begun, NAME).trim() !== ''
  const adds = (what: 'label' | 'group', isBegun: boolean) => (
    <Button
      look="quiet"
      size="medium"
      icon="plus"
      off={offToWrite(off)}
      label={isBegun ? `Resume draft: add a ${what}` : undefined}
      onPress={() => {
        setAdding(what)
      }}
    >
      {isBegun ? 'Resume draft' : `Add a ${what}`}
    </Button>
  )
  return (
    <>
      <Section name="Labels" setting="team-labels" place="team-labels" bare note={<>{labels.length > 10 && `${counted(labels.length, 'label')}. `}Labels sort your issues any way you like. In a group you can allow only one label on each issue.</>}>
        <div className="team-list">
          {long && labels.length > 0 ? (
            <Windowed ref={virtual} label={`Labels of ${team.name}`} place="labels" className="team-labels" rows={lines} height={47}
              keyOf={lineKey} textOf={said} deps={[team, off, props.counts, props.edit, props.useDrafts, props.useField, props.useUnsaved, props.onIssues, props.onJoin, props.onTrash]}>
              {(line) => draw(line, 'div')}
            </Windowed>
          ) : (
            <ul ref={list} aria-label={`Labels of ${team.name}`}>{lines.map((line) => draw(line, 'li'))}</ul>
          )}
          {labels.length === 0 && <p className="team-list-none">No labels yet.</p>}
          <div className="team-list-more">
            {adds('label', isLabelBegun)}
            {adds('group', isGroupBegun)}
          </div>
        </div>
        <p className="settings-foot">Merging keeps every issue and replaces the first label with the second.</p>
      </Section>
      {named && naming !== null && (
        <GroupName
          name={naming.name} team={team} off={off} useDrafts={props.useDrafts}
          onClose={() => { setNaming(null) }}
          returnTo={() => {
            const current = groupsRef.current
            const group = current.find(({ name }) => name === renamed.current?.to)
              ?? current.find(({ name }) => name === naming.name)
              ?? current.find((one) => keyOf(one) === naming.key)
            if (group?.name == null) return virtual.current?.returnTo()
            const button = buttonOf(group.name)
            if (!button) virtual.current?.focusOn(keyOf(group))
            return button
          }}
          onSave={(to) => {
            const change = { to }
            renamed.current = change
            return props.edit(renamedGroup(named, to)).finally(() => {
              // The dialog asks where to return in the next frame.
              requestAnimationFrame(() => {
                if (renamed.current === change) renamed.current = null
              })
            })
          }}
        />
      )}
      {adding && <Adding {...props} groups={groups} isGroup={adding === 'group'} onClose={() => { setAdding(null) }} />}
    </>
  )
}

/** A name for a group that nobody has. */
const isNewGroup = (name: string, groups: readonly LabelGroup[]) => name.trim() !== '' && !groups.some((one) => one.name === name.trim())

/** What the head of a group is called among the lines of the list. */
const headOf = (name: string | null) => `group ${name ?? ''}`
/** The button of a group that is called so, wherever it stands by now. */
const buttonOf = (name: string) => activeScreen().querySelector<HTMLElement>(`[data-place="team-labels"] [data-group="${CSS.escape(headOf(name))}"] .icon-button`)

/** By its first label and not by its name: with another name it stays the same line, and whoever
    is in it stays there. */
const keyOf = ({ name, labels }: LabelGroup) => `group ${name === null ? 'none' : String(Math.min(...labels.map(({ id }) => id)))}`

const lineKey = (line: LabelGroup | LabelView) => 'labels' in line ? keyOf(line) : String(line.id)

// The team can't lift a rule that holds for every team.
const ruleOf = ({ labels }: LabelGroup, team: TeamView) =>
  labels.find((label) => label.team === null && label.pick_one) ?? labels.find((label) => label.team === team.prefix) ?? labels[0]
const scopeOf = (group: LabelGroup, team: TeamView) => ruleOf(group, team)?.team === null ? ' · For every team' : ''

/** The head of a group, with what holds for all of it. Its name is kept at each of its labels. */
function Group({ Tag, team, group, off, edit, useDrafts, onName }: LabelsProps & {
  Tag: 'div' | 'li'
  group: LabelGroup
  onName: (name: string) => void
}) {
  const { name, pickOne } = group
  const isBegun = textOf(useDrafts(aboutOf({ team: team.prefix })), nameDraft(name ?? '')).trim() !== ''
  const at = ruleOf(group, team)
  const scope = scopeOf(group, team)
  return (
    <Tag className="team-line team-group" data-group={headOf(name)} data-key={Tag === 'li' ? headOf(name) : undefined} tabIndex={-1}>
      <h2><Words>{name ?? 'Ungrouped'}</Words></h2>
      {name !== null && at && (
        <>
          <Switch
            label={`Only one label of ${name} on an issue${scope}`}
            isSelected={pickOne}
            off={off}
            onChange={(to) => {
              edit([{ what: { label: at.id }, changes: [{ field: 'pick_one', from: pickOne, to }] }]).catch(quietly)
            }}
          >
            {`Only one of these on an issue${scope}`}
          </Switch>
          <Menu label={`The group ${name}`} width={220} button={<IconButton icon="more" label={`More about the group ${name}`} size={30} iconSize={18} />}>
            <MenuItem icon="write" off={offToWrite(off)} onAction={() => { onName(name) }}>{isBegun ? 'Resume renaming…' : 'Rename…'}</MenuItem>
          </Menu>
        </>
      )}
    </Tag>
  )
}

interface GroupNameProps extends Pick<LabelsProps, 'team' | 'off' | 'useDrafts'> {
  name: string
  onClose: () => void
  onSave: (to: string) => Promise<unknown>
  /** Where the focus goes if the group isn't what it was. */
  returnTo: ReturnTo
}

function GroupName({ name, team, off, useDrafts, onClose, onSave, returnTo }: GroupNameProps) {
  const writing = useDrafts(aboutOf({ team: team.prefix }))
  const draft = nameDraft(name)
  const text = textOf(writing, draft, name)
  const isSame = text.trim() === '' || text.trim() === name
  // If it goes by itself, somebody is in the middle of a word.
  const isOurs = useRef(false)
  useLayoutEffect(() => () => {
    if (!isOurs.current) restKeys()
  }, [])
  const close = () => {
    isOurs.current = true
    onClose()
  }
  const save = () => {
    if (isSame || off !== undefined) return
    // The words stay a draft until the server has them.
    onSave(text.trim()).then(() => {
      writing.putAway(draft, text)
    }, quietly)
    close()
  }
  return (
    <Dialog
      title={`Another name for the group ${name}`}
      width={440}
      isOpen
      onClose={close}
      returnTo={returnTo}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={isSame} off={off} onPress={save}>Save</Button>
        </>
      }
    >
      <div
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          save()
        }}
      >
        <Field label="Name" autoFocus off={whileAway(off)} value={text} onChange={(to) => { writing.write(draft, to) }} />
      </div>
    </Dialog>
  )
}

/** What stands for "in no group" where one can be chosen. No group has an empty name. */
const NONE = ''

function Row({ Tag, issues, isOwnLook, note, onIssues, label, groups, counts, off, edit, useField, useUnsaved, onJoin, onTrash }: LabelsProps & { Tag: 'div' | 'li'; issues: number; isOwnLook: boolean; note: string; label: LabelView; groups: readonly LabelGroup[] }) {
  const { id, name, color, group } = label
  const writing = useField({ label: id }, 'name', name)
  const isSaving = isBeingSaved(useUnsaved({ label: id }))
  const [isOpen, setOpen] = useState(false)
  const change = (changes: Edit['changes']) => {
    if (off === undefined) edit([{ what: { label: id }, changes }]).catch(quietly)
  }
  return (
    <Tag className="team-line" data-key={Tag === 'li' ? id : undefined} tabIndex={-1}>
      <LabelDot color={color} />
      <span className="team-label-name">
        <NameInPlace label={`Name of ${name}`} {...{ name, writing, isOpen, isSaving, off }} isFixed={isOwnLook} onOpen={setOpen} />
      </span>
      <span className="team-line-note">
        {note}
      </span>
      <span className="team-line-count">{issues > 0 && (
        <Opens label={`${counted(issues, 'issue')} with ${name}: show the issues`} onPress={() => { onIssues(label) }}>{counted(issues, 'issue')}</Opens>
      )}</span>
      <Menu label={name} width={248} button={<IconButton icon="more" label={`More about ${name}`} size={30} iconSize={18} />}>
        {!isOwnLook && <MenuItem icon="write" off={offToWrite(off)} onAction={() => { setOpen(true) }}>Rename</MenuItem>}
        <SubMenu label="Change color" icon="brush" off={off}>
          <MenuSection label="Color" value={color ?? ''} onChange={(to) => { if (to !== color) change([{ field: 'color', from: color, to }]) }}>
            {markColors.map((one) => <MenuItem key={one} id={one} icon={<LabelDot color={one} />}>{colorName(one)}</MenuItem>)}
          </MenuSection>
        </SubMenu>
        {!isOwnLook && (
          <SubMenu label="Move to group" icon="folder" off={off}>
            <MenuSection
              label="Group"
              value={group ?? NONE}
              onChange={(to) => {
                if (to !== (group ?? NONE)) change([{ field: 'group', from: group, to: to === NONE ? null : to }])
              }}
            >
              {groups.flatMap((one) => (one.name === null ? [] : [<MenuItem key={one.name} id={one.name}>{one.name}</MenuItem>]))}
              <MenuItem id={NONE}>Ungrouped</MenuItem>
            </MenuSection>
          </SubMenu>
        )}
        {!isOwnLook && counts && <MenuItem icon="same" off={off} onAction={() => { onJoin(label) }}>Merge labels…</MenuItem>}
        <MenuRule />
        <MenuItem icon="trash" off={off} onAction={() => { onTrash(label) }}>Move to Trash…</MenuItem>
      </Menu>
    </Tag>
  )
}

/** A new label, or a new group: that begins with its first label, because the server keeps a
    group only at its labels. */
function Adding({ team, groups, isGroup, off, onClose, useSend, useUnsaved, useDrafts }: LabelsProps & { groups: readonly LabelGroup[]; isGroup: boolean; onClose: () => void }) {
  const writing = useDrafts(aboutOf({ team: team.prefix }))
  const sending = useSend()
  const [name, color, group] = [textOf(writing, NAME), textOf(writing, COLOR), textOf(writing, GROUP)]
  const isThere = groups.some((one) => one.name === group)
  const isMissing = name.trim() === '' || (isGroup && group.trim() === '')
  const write = (which: string, text: string) => {
    letGoOfNo(sending)
    writing.write(which, text)
  }
  // A name for a new group that was begun and left doesn't go along with a plain label.
  const of = isGroup || isThere ? group.trim() : ''
  const op: Op = { owner: { add_label_to_team: { team: team.prefix, group: of === '' ? null : of, name: name.trim(), color: color === '' ? null : color } } }
  // Also if it was sent before this window went and came back.
  const isBusy = isOnItsWay(useUnsaved(), op) || sending.isSaving
  const isStill = useStillSays(JSON.stringify([name, color, group]))
  const add = () => {
    if (isBusy || isMissing || off !== undefined) return
    sending.send(op, () => {
      const isSame = isStill()
      writing.putAway(NAME, name)
      writing.putAway(COLOR, color)
      if (of !== '') writing.putAway(GROUP, group)
      if (isSame) onClose()
    })
  }
  return (
    <Dialog
      title={isGroup ? 'Add a group' : 'Add a label'}
      sub={isGroup ? 'Add the first label to create a group. You can add more later.' : undefined}
      width={480}
      isOpen
      onClose={onClose}
      note={isGroup ? 'By default, each issue can have one label from this group.' : undefined}
      actions={
        <>
          <Button onPress={onClose}>{isBusy ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={isMissing} isPending={isBusy} off={off} onPress={add}>Add label</Button>
        </>
      }
    >
      <div
        className="team-new"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || event.target.type !== 'text') return
          event.preventDefault()
          add()
        }}
      >
        {isGroup && <Field label="Group name" autoFocus off={whileAway(off)} value={group} onChange={(text) => { write(GROUP, text) }} />}
        <Field label={isGroup ? 'First label' : 'Name'} autoFocus={!isGroup} off={whileAway(off)} value={name} onChange={(text) => { write(NAME, text) }} />
        <Swatches
          label="Color"
          choices={markColors.map((id) => ({ id, name: colorName(id), show: <LabelDot color={id} /> }))}
          value={markColors.find((one) => one === color) ?? null}
          onChange={(to) => { write(COLOR, to) }}
        />
        {!isGroup && groups.some((one) => one.name !== null) && (
          <div className="team-new-pick">
            <p className="project-label">Group</p>
            <Picker
              label="Group"
              none="Ungrouped"
              caret
              choices={[{ id: NONE, name: 'Ungrouped' }, ...groups.flatMap((one) => (one.name === null ? [] : [{ id: one.name, name: one.name }]))]}
              value={isThere ? group : NONE}
              onChange={(to) => { write(GROUP, to) }}
            />
          </div>
        )}
        <Refused what="Not added." isKept>{sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
