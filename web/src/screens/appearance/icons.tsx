import { Icon } from '../../icons/icon.tsx'
import { IconsProvider, type IconSet } from '../../icons/ink.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Section, Setting } from '../settings/section.tsx'
import type { WholeLook } from '../yours/made-of.ts'

const sets: readonly { id: IconSet; name: string }[] = [
  { id: 'pencil', name: 'Pencil' },
  { id: 'stamp', name: 'Stamp' },
  { id: 'yarn', name: 'Yarn' },
]

/** The three icon sets, each with a few of its icons, and the height of a row. */
export function IconsAndRows({ look, onLook, off }: { look: WholeLook; onLook: (look: WholeLook) => void; off?: string | undefined }) {
  return (
    <Section name="Icons and row height">
      <Setting id="icons" name="Icons">
        <Segments
          label="Icons"
          value={look.icons}
          onChange={(icons) => { onLook({ ...look, icons }) }}
          choices={sets.map(({ id, name }) => ({
            id, name,
            icon: <IconsProvider set={id}><span className="looks-icon-set"><Icon name="inbox" size={17} /><Icon name="board" size={17} /><Icon name="docs" size={17} /></span></IconsProvider>,
          }))}
          off={off}
        />
      </Setting>
      <Setting id="row-height" name="Row height" hint="Compact rows show about a third more issues.">
        <Segments
          label="Row height"
          value={look.rows}
          onChange={(rows) => { onLook({ ...look, rows }) }}
          choices={[{ id: 'roomy', name: 'Roomy' }, { id: 'compact', name: 'Compact' }]}
          off={off}
        />
      </Setting>
    </Section>
  )
}
