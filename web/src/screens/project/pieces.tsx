import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { colorName, pickedColors, ProjectMark, type PickedColor } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Picker } from '../../parts/picker.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import './project.css'

/** Not the accent: that is another color in each theme. */
export const markColors = pickedColors.filter((color) => color !== 'acc')

interface MarkPickProps {
  value: string | null
  onChange: (color: PickedColor) => void
  off?: string | undefined
}

/** The mark of a project, in one of its colors. */
export function MarkPick({ value, onChange, off }: MarkPickProps) {
  return (
    <ToggleButtonGroup
      aria-label="Color"
      className="mark-pick"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={value === null ? [] : [value]}
      onSelectionChange={(keys) => {
        const color = markColors.find((one) => keys.has(one))
        if (color && off === undefined) onChange(color)
      }}
    >
      {markColors.map((color) => (
        <ToggleButton key={color} id={color} aria-label={colorName(color)} className="mark-pick-one" {...(off !== undefined && { 'aria-disabled': true })}>
          <ProjectMark color={color} size={22} />
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

/** What stands for nobody. The core counts its crew from 1. */
const NOBODY = -1
/** And for the owner. */
const YOU = 0

interface LeadPickProps {
  crew: readonly CrewView[]
  /** A name, `owner` for you, or `null` for nobody. */
  value: string | null
  onChange: (name: string | null) => void
  off?: string | undefined
}

/** Who leads a project. That can be nobody. */
export function LeadPick({ crew, value, onChange, off }: LeadPickProps) {
  const chosen = value === null ? NOBODY : value === OWNER ? YOU : (crew.find(({ name }) => name === value)?.id ?? null)
  return (
    <Picker
      label="Lead"
      // Whoever has left isn't in the list any more, and still leads it.
      none={value ?? 'No lead'}
      caret
      off={off}
      search={crew.length > 8 ? 'Find a crew member' : undefined}
      choices={[
        { id: NOBODY, name: 'No lead', icon: 'nobody' },
        { id: YOU, name: whoName(OWNER), icon: <Portrait name={whoName(OWNER)} owner size={22} silent /> },
        ...crew.map(({ id, name, portrait }) => ({ id, name, icon: <Portrait name={name} face={portrait} size={22} silent /> })),
      ]}
      value={chosen}
      onChange={(id) => {
        onChange(id === YOU ? OWNER : crew.find((one) => one.id === id)?.name ?? null)
      }}
    />
  )
}
