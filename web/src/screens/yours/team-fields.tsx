import { useRef, useState, type RefObject } from 'react'
import { Button as Handle } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { DropIndicator, useDragAndDrop, type DragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Grip } from '../../icons/marks.tsx'
import { endsLostDrag } from '../../parts/after-drag.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { PageHead, type PageTab } from '../../parts/page-head.tsx'
import { Switch } from '../../parts/tick.tsx'
import { focusAfterMove } from './after-move.ts'
import { kindNames, moved } from './field-values.ts'
import type { FieldKind, OwnField } from './made-of.ts'
import { Rename } from './rename.tsx'
import './fields.css'

const kindIcons: Record<FieldKind, IconName> = {
  text: 'text', number: 'number', date: 'calendar', yes_no: 'todo', one_of: 'tag', some_of: 'several', link: 'link',
}

export interface TeamFieldsProps {
  /** The name of the team. */
  team: string
  /** All pages of its settings, and which one this is: "Own fields". */
  tabs: readonly PageTab[]
  page: string
  fields: readonly OwnField[]
  /** On how many issues each of them is filled in. */
  used: (field: number) => number
  /** Where those issues are. */
  issuesOf: (field: number) => string
  /** Opens the window for a new one. */
  onAdd: () => void
  /** `from`: the name that it had, as it was seen here. */
  onName: (field: number, name: string, from: string) => void
  onAgents: (field: number, may: boolean) => void
  /** In front of another one, or with `null` to the end. */
  onMove: (field: number, before: number | null) => void
  onTrash: (field: OwnField) => void
  off?: string | undefined
}

/** A team's settings, the page with the fields that somebody added. */
export function TeamFields({ team, tabs, page, onAdd, off, ...list }: TeamFieldsProps) {
  const add = useRef<HTMLButtonElement>(null)
  return (
    <>
      <PageHead title={`Settings of ${team}`} tabs={tabs} page={page} />
      <div className="settings">
        <div>
          <p className="settings-intro">
            Fields that you add yourself.
            <br />
            Every issue of <Words>{team}</Words> gets them, and they show in filters and in the table.
          </p>
          <div className="fields-all">
            {list.fields.length > 0 && <p className="fields-may" aria-hidden="true">Agents may fill it in</p>}
            <div className="settings-list">
              <Lines {...list} add={add} off={off} />
              <div className="fields-add">
                <Button ref={add} look="plain" icon="plus" off={off} onPress={onAdd}>Add a field</Button>
              </div>
            </div>
          </div>
          <p className="settings-foot">
            An agent never writes over something that you filled in.
            <br />
            A field keeps its kind: if you want another kind, add a new field.
          </p>
        </div>
      </div>
    </>
  )
}

type LinesProps = Pick<TeamFieldsProps, 'fields' | 'used' | 'issuesOf' | 'onName' | 'onAgents' | 'onMove' | 'onTrash' | 'off'> & {
  add: RefObject<HTMLButtonElement | null>
}

function Lines({ fields: given, used, issuesOf, onName, onAgents, onMove, onTrash, off, add }: LinesProps) {
  const fields = [...given].sort((a, b) => a.position - b.position)
  /** Which one gets another name. */
  const [renames, setRenames] = useState<number | null>(null)
  const [says, setSays] = useState('')
  const list = useRef<HTMLDivElement>(null)
  /** The focus goes back to the line itself, and never to a button in it. */
  const lineOf = (id: number) => list.current?.querySelector<HTMLElement>(`[data-key="${String(id)}"]`)
  const { dragAndDropHooks }: DragAndDrop = useDragAndDrop({
    // Not by leaving `getItems` out: a list that can be dragged at one moment and not at the next one breaks the page.
    isDisabled: off !== undefined,
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': fields.find(({ id }) => id === key)?.name ?? '' })),
    pointerDragSource: 'handle',
    onReorder: ({ keys, target }) => {
      const [id] = [...keys].map(Number)
      const at = fields.findIndex((one) => one.id === target.key)
      if (off !== undefined || id === undefined || at < 0 || target.dropPosition === 'on') return
      const before = target.dropPosition === 'before' ? fields[at]?.id : fields[at + 1]?.id
      const now = moved(fields, id, before ?? null)
      if (now === fields) return
      const next = now[now.findIndex((one) => one.id === id) + 1]
      onMove(id, next?.id ?? null)
      focusAfterMove(() => lineOf(id))
      setSays(`${fields.find((one) => one.id === id)?.name ?? ''} is number ${String(now.findIndex((one) => one.id === id) + 1)} of ${String(now.length)} now`)
    },
    onDragEnd: () => { endsLostDrag(dragAndDropHooks) },
    renderDropIndicator: (target) => <DropIndicator target={target} className="field-between" />,
  })
  return (
    <>
      <GridList
        ref={list}
        aria-label="Own fields"
        className="fields-list"
        items={fields}
        dependencies={[renames, off, used, issuesOf]}
        dragAndDropHooks={dragAndDropHooks}
        // What stands in a line keeps the arrows and the letters. Tab goes from one to the next.
        keyboardNavigationBehavior="tab"
        renderEmptyState={() => <p className="fields-none">There is no field of your own yet.</p>}
        {...lettersAreShortcuts}
      >
        {(field) => {
          const { id, name, kind, choices, agents_may_set: may } = field
          const count = used(id)
          const what = kindNames[kind] + (choices.length > 0 ? `: ${[...choices].sort((a, b) => a.position - b.position).map((one) => one.name).join(', ')}` : '')
          return (
            <GridListItem id={id} textValue={`${name}, ${what}`} className="field-line">
              <Handle slot="drag" className="field-grip" aria-label={`Move ${name}`} isDisabled={off !== undefined}><Grip /></Handle>
              <Icon name={kindIcons[kind]} color="acc" />
              {renames === id ? (
                <Rename
                  name={name}
                  taken={fields.filter((one) => one.id !== id).map((one) => one.name)}
                  what="A field"
                  off={off}
                  onName={(to, was) => {
                    onName(id, to, was)
                    setRenames(null)
                    lineOf(id)?.focus()
                  }}
                  onClose={() => {
                    setRenames(null)
                    lineOf(id)?.focus()
                  }}
                />
              ) : (
                <span className="field-words">
                  <strong><Words>{name}</Words></strong>
                  <span><Words>{what}</Words></span>
                </span>
              )}
              <span className="field-used">{count > 0 && <Leads className="field-link" href={issuesOf(id)}>{count} {count === 1 ? 'issue' : 'issues'}</Leads>}</span>
              <span className="field-may">
                <Switch
                  label={`Agents may fill in ${name}`}
                  isSelected={may}
                  off={off}
                  onChange={(now) => {
                    onAgents(id, now)
                  }}
                >
                  {''}
                </Switch>
              </span>
              <Menu
                label={name}
                width={214}
                returnTo={() => lineOf(id) ?? add.current}
                button={<IconButton icon="more" iconSize={18} size={32} label={`More about ${name}`} off={off} />}
              >
                <MenuItem icon="write" onAction={() => { setRenames(id) }}>Change its name</MenuItem>
                <MenuItem
                  icon="trash"
                  onAction={() => {
                    // The next line gets the focus, or the one before, or the button below.
                    const at = fields.findIndex((one) => one.id === id)
                    const next = fields[at + 1] ?? fields[at - 1]
                    onTrash(field)
                    setSays(`${name} is in the trash`)
                    requestAnimationFrame(() => {
                      ;(next ? lineOf(next.id) : add.current)?.focus()
                    })
                  }}
                >
                  Put it in the trash
                </MenuItem>
              </Menu>
            </GridListItem>
          )
        }}
      </GridList>
      <p role="status" className="unseen">{says}</p>
    </>
  )
}
