import type { ReactElement } from 'react'
import { Collection } from 'react-aria-components/Collection'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection } from 'react-aria-components/ListBox'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Lead } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'

/** One thing to choose. The lines of the Mac's menus fit in as they are. */
export interface Choice {
  id: string
  name: string
  icon?: IconName | ReactElement
  /** What it means, below its name. */
  note?: string
  /** Lines of one group stand together, under this title. */
  group?: string | undefined
  /** At its end, such as how many there are. */
  right?: string | number | undefined
}

interface PickProps {
  label: string
  choices: readonly Choice[]
  /** What is chosen now. */
  value: readonly string[]
  /** One of them, or as many as one likes. */
  several?: boolean
  onPick: (id: string, isOn: boolean) => void
}

/** A list to choose from, each line high enough for a finger. A press chooses, and the arrow
    keys only go along the lines. */
export function Pick({ label, choices, value, several = false, onPick }: PickProps) {
  // Those without a group first: below a group they would look as if they belonged to it.
  const named = new Set(choices.flatMap(({ group }) => group ?? []))
  const groups = [...(choices.some(({ group }) => group === undefined) ? [undefined] : []), ...named]
  const line = ({ id, name, icon, note, right }: Choice) => (
    <ListBoxItem key={id} id={id} textValue={name} className="line pick-line">
      {({ isSelected }) => (
        <>
          <Lead icon={icon} size={22} />
          <span className="line-words"><Words>{name}</Words>{note !== undefined && <span className="small"><Words>{note}</Words></span>}</span>
          {right !== undefined && <span className="line-now">{right}</span>}
          <span className="pick-mark">{isSelected && <Icon name="check" size={21} color="acc" />}</span>
        </>
      )}
    </ListBoxItem>
  )
  return (
    <ListBox
      aria-label={label}
      className="pick"
      selectionMode={several ? 'multiple' : 'single'}
      selectionBehavior="toggle"
      selectedKeys={value}
      onSelectionChange={(keys) => {
        if (keys === 'all') return
        const now = [...keys].map(String)
        const changed = now.find((id) => !value.includes(id)) ?? value.find((id) => !now.includes(id))
        if (changed !== undefined) onPick(changed, now.includes(changed))
      }}
    >
      {groups.length <= 1 && groups[0] === undefined ? choices.map(line) : groups.map((group) => (
        <ListBoxSection key={group ?? ''} id={`group ${group ?? ''}`} aria-label={group ?? label}>
          {group !== undefined && <Header className="pick-group"><Words>{group}</Words></Header>}
          <Collection>{choices.filter((one) => one.group === group).map(line)}</Collection>
        </ListBoxSection>
      ))}
    </ListBox>
  )
}
