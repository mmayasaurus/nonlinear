import { useEffect, useRef } from 'react'
import { Button as Handle } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { colorName, Grip, LabelDot, pickedColors } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { finished, hasChoices, withChoice, withMovedChoices, type FieldDraft } from './field-draft.ts'
import type { FieldKind, NewOwnField } from './own.ts'
import './field-new.css'

const kinds: { id: FieldKind; name: string; icon: IconName }[] = [
  { id: 'text', name: 'Text', icon: 'text' }, { id: 'number', name: 'Number', icon: 'number' }, { id: 'date', name: 'Date', icon: 'calendar' },
  { id: 'yes_no', name: 'Yes or no', icon: 'todo' }, { id: 'one_of', name: 'One choice', icon: 'tag' },
  { id: 'some_of', name: 'Several choices', icon: 'several' }, { id: 'link', name: 'Link', icon: 'link' },
]

export interface FieldNewProps {
  /** The name of the team whose issues get it. */
  team: string
  isOpen: boolean
  /** "Cancel" and Esc too. What was written stays in `draft`. */
  onClose: () => void
  draft: FieldDraft
  onDraft: (draft: FieldDraft) => void
  /** The names of the fields that are there. */
  taken: readonly string[]
  onAdd: (field: NewOwnField) => void
  /** It is on its way. Until the server has it the window stays. */
  isSaving?: boolean
  /** The server's own sentence. */
  refused?: string | undefined
  off?: string | undefined
  returnTo?: ReturnTo
}

/** The small window that makes a field of the owner's own. */
export function FieldNew({ team, isOpen, onClose, draft, onDraft, taken, onAdd, isSaving = false, refused, off, returnTo }: FieldNewProps) {
  const now = finished(draft, taken)
  const wrong = 'missing' in now ? now.missing : null
  const isTwice = 'twice' in now
  const add = () => {
    if ('field' in now && off === undefined && !isSaving) onAdd(now.field)
  }
  return (
    <Dialog
      title="A field of your own"
      sub={<>Every issue of <Words>{team}</Words> gets it. It shows on the issue, in filters and in the table.</>}
      width={600}
      isOpen={isOpen}
      onClose={() => {
        if (!isSaving) onClose()
      }}
      {...(returnTo && { returnTo })}
      actions={
        <>
          <Button isDisabled={isSaving} onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={!('field' in now)} isPending={isSaving} off={off} onPress={add}>Add the field</Button>
        </>
      }
    >
      <div className="field-new">
        <div
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            add()
          }}
        >
          <Field
            label="What is it called?" autoFocus value={draft.name} {...(isTwice && wrong !== null && { error: wrong })}
            onChange={(name) => {
              onDraft({ ...draft, name })
            }}
          />
        </div>
        <div>
          <p className="field-new-label" id="field-new-kind">What goes in it?</p>
          <ToggleButtonGroup
            aria-labelledby="field-new-kind" className="field-new-kinds" selectionMode="single" disallowEmptySelection selectedKeys={[draft.kind]}
            onSelectionChange={(keys) => {
              const kind = kinds.find(({ id }) => keys.has(id))?.id
              if (!kind) return
              const next = { ...draft, kind }
              onDraft(hasChoices(kind) && draft.choices.length === 0 ? withChoice(next) : next)
            }}
          >
            {kinds.map(({ id, name, icon }) => (
              <ToggleButton key={id} id={id} className="field-new-kind"><Icon name={icon} size={18} /><span>{name}</span></ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
        {hasChoices(draft.kind) && <ChoiceLines draft={draft} onDraft={onDraft} />}
        {!isTwice && wrong !== null && <p className="field-new-wrong" role="alert">{wrong}</p>}
        <div className="field-new-agents">
          <span>
            <strong>Agents may fill this in</strong>
            <span>Never over something you picked yourself.</span>
          </span>
          <Switch
            label="Agents may fill this in" isSelected={draft.agents}
            onChange={(agents) => {
              onDraft({ ...draft, agents })
            }}
          >
            {draft.agents ? 'On' : 'Off'}
          </Switch>
        </div>
        <Refused what="Not added." isKept>{refused}</Refused>
      </div>
    </Dialog>
  )
}

/** The choices, the best one first. They are moved by their grip, with the pointer or the keys. */
function ChoiceLines({ draft, onDraft }: Pick<FieldNewProps, 'draft' | 'onDraft'>) {
  const { choices } = draft
  const list = useRef<HTMLDivElement>(null)
  /** The line that was just added gets the caret. */
  const isNew = useRef(false)
  useEffect(() => {
    if (!isNew.current) return
    isNew.current = false
    ;[...(list.current?.querySelectorAll('input') ?? [])].at(-1)?.focus()
  }, [choices.length])
  const change = (key: string, more: Partial<FieldDraft['choices'][number]>) => {
    onDraft({ ...draft, choices: choices.map((one) => (one.key === key ? { ...one, ...more } : one)) })
  }
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': choices.find((one) => one.key === key)?.name ?? '' })),
    pointerDragSource: 'handle',
    onReorder: ({ keys, target }) => {
      if (target.dropPosition !== 'on') onDraft(withMovedChoices(draft, new Set([...keys].map(String)), String(target.key), target.dropPosition))
    },
  })
  const another = () => {
    isNew.current = true
    onDraft(withChoice(draft))
  }
  return (
    <div ref={list}>
      <p className="field-new-label" id="field-new-choices">The choices, best first</p>
      <div className="field-new-choices">
        {/* The fields in it keep the arrows and the letters: Tab goes from one thing to the next. */}
        <GridList aria-labelledby="field-new-choices" items={choices} dragAndDropHooks={dragAndDropHooks} keyboardNavigationBehavior="tab">
          {({ key, name, color }) => {
            const called = name.trim() || 'this choice'
            return (
              <GridListItem id={key} textValue={called} className="field-new-choice">
                <Handle slot="drag" className="field-new-grip" aria-label={`Move ${called}`}><Grip /></Handle>
                <Menu
                  label={`Color of ${called}`} side="bottom start" width={180}
                  button={<Button size="small" label={`Color of ${called}: ${colorName(colorOf(color))}`}><LabelDot color={color} /></Button>}
                >
                  <MenuSection label="Color" value={color} onChange={(to) => { change(key, { color: to }) }}>
                    {pickedColors.filter((one) => one !== 'acc').map((one) => <MenuItem key={one} id={one} icon={<LabelDot color={one} />}>{colorName(one)}</MenuItem>)}
                  </MenuSection>
                </Menu>
                <div
                  className="field-new-name"
                  // Before the list, which has uses of its own for Enter.
                  onKeyDownCapture={(event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    event.stopPropagation()
                    if (name.trim() !== '') another()
                  }}
                >
                  <Field label="Name of the choice" hideLabel look="bare" placeholder="Name it" value={name} onChange={(to) => { change(key, { name: to }) }} />
                </div>
                <IconButton
                  icon="close" size={26} iconSize={14} label={`Take ${called} away`}
                  onPress={() => {
                    onDraft({ ...draft, choices: choices.filter((one) => one.key !== key) })
                  }}
                />
              </GridListItem>
            )
          }}
        </GridList>
        <div className="field-new-more"><Button look="quiet" icon="plus" again onPress={another}>Another choice</Button></div>
      </div>
    </div>
  )
}

const colorOf = (color: string) => pickedColors.find((one) => one === color) ?? 'mut'
