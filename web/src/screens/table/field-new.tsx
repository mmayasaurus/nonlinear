import { useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { colorName, LabelDot, pickedColors } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { finished, hasChoices, withChoice, withMovedChoices, type FieldDraft } from './field-draft.ts'
import { MoveGrip, useMoving } from './moving.tsx'
import type { FieldKind, NewOwnField } from './own.ts'
import './field-new.css'

const kinds: { id: FieldKind; name: string; icon: IconName }[] = [
  { id: 'person', name: 'Person', icon: 'person' },
  { id: 'text', name: 'Text', icon: 'text' }, { id: 'number', name: 'Number', icon: 'number' }, { id: 'date', name: 'Date', icon: 'calendar' },
  { id: 'yes_no', name: 'Yes or no', icon: 'todo' }, { id: 'one_of', name: 'One choice', icon: 'tag' },
  { id: 'some_of', name: 'Several choices', icon: 'several' }, { id: 'link', name: 'Link', icon: 'link' },
]

export interface FieldNewProps {
  /** The name of the team whose issues get it. */
  team: string
  chooseTeam?: boolean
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
export function FieldNew({ team, chooseTeam, isOpen, onClose, draft, onDraft, taken, onAdd, isSaving = false, refused, off, returnTo }: FieldNewProps) {
  const now = finished(draft, taken)
  const wrong = 'missing' in now ? now.missing : null
  const isTwice = 'twice' in now
  const add = () => {
    if ('field' in now && off === undefined && !isSaving) onAdd(now.field)
  }
  return (
    <Dialog
      title="New custom field"
      sub={<>Show this field on issues {draft.allTeams ? 'in all teams' : <>in <Words>{team}</Words></>}, in filters and in the table.</>}
      width={600}
      isOpen={isOpen}
      onClose={() => {
        if (!isSaving) onClose()
      }}
      {...(returnTo && { returnTo })}
      actions={
        <>
          <Button isDisabled={isSaving} onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={!('field' in now)} isPending={isSaving} off={off} onPress={add}>Add field</Button>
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
            label="Field name" autoFocus value={draft.name} {...(isTwice && wrong !== null && { error: wrong })}
            onChange={(name) => {
              onDraft({ ...draft, name })
            }}
          />
        </div>
        <div>
          <p className="field-new-label" id="field-new-kind">Field type</p>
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
        {chooseTeam && (
          <div className="field-new-agents">
            <strong>Use in all teams</strong>
            <Switch label="Use in all teams" isSelected={draft.allTeams ?? false} onChange={(allTeams) => { onDraft({ ...draft, allTeams }) }}>
              {draft.allTeams ? 'On' : 'Off'}
            </Switch>
          </div>
        )}
        <div className="field-new-agents">
          <span>
            <strong>Allow agents to set this field</strong>
            <span>Agents can’t replace a value you chose.</span>
          </span>
          <Switch
            label="Allow agents to set this field" isSelected={draft.agents}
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
  /** The line that was just added gets the caret as soon as it is drawn. */
  const [newest, setNewest] = useState<string | null>(null)
  const change = (key: string, more: Partial<FieldDraft['choices'][number]>) => {
    onDraft({ ...draft, choices: choices.map((one) => (one.key === key ? { ...one, ...more } : one)) })
  }
  const moving = useMoving({
    keys: choices.map(({ key }) => key),
    nameOf: (key) => choices.find((one) => one.key === key)?.name ?? '',
    onMove: (keys, to, place) => { onDraft(withMovedChoices(draft, keys, to, place)) },
  })
  const another = () => {
    const next = withChoice(draft)
    setNewest(next.choices.at(-1)?.key ?? null)
    onDraft(next)
  }
  return (
    <div>
      <p className="field-new-label" id="field-new-choices">Choices in order of preference</p>
      <div className="field-new-choices">
        <GridList aria-labelledby="field-new-choices" items={choices} {...moving}>
          {({ key, name, color }) => {
            const called = name.trim() || 'this choice'
            return (
              <GridListItem id={key} textValue={called} className="field-new-choice">
                <MoveGrip name={called} />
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
                  <Field label="Choice name" hideLabel look="bare" autoFocus={key === newest} placeholder="Name it" value={name} onChange={(to) => { change(key, { name: to }) }} />
                </div>
                <IconButton
                  icon="close" size={26} iconSize={14} label={`Remove ${called}`}
                  onPress={() => {
                    onDraft({ ...draft, choices: choices.filter((one) => one.key !== key) })
                  }}
                />
              </GridListItem>
            )
          }}
        </GridList>
        <div className="field-new-more"><Button look="quiet" icon="plus" again onPress={another}>Add choice</Button></div>
      </div>
    </div>
  )
}

const colorOf = (color: string) => pickedColors.find((one) => one === color) ?? 'mut'
