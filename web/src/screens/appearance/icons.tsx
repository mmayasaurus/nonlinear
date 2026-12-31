import { RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../../icons/icon.tsx'
import { IconsProvider, type IconSet } from '../../icons/ink.tsx'
import { useOff } from '../../parts/off.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { WholeLook } from '../yours/made-of.ts'
import { SidePicture } from './preview.tsx'

const sets: readonly { id: IconSet; name: string; says: string }[] = [
  { id: 'pencil', name: 'Pencil', says: 'One thin line, as if drawn by hand' },
  { id: 'stamp', name: 'Stamp', says: 'Filled and bold, seen from far away' },
  { id: 'yarn', name: 'Yarn', says: 'Soft thread with a running stitch' },
]

/** The three icon sets, each on a sidebar, and the height of a row. */
export function IconsAndRows({ look, onLook, off }: { look: WholeLook; onLook: (look: WholeLook) => void; off?: string | undefined }) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <div className="looks-icons">
      <RadioGroup
        {...whileOff}
        isReadOnly={isOff}
        aria-label="Icons"
        data-setting="icons"
        orientation="horizontal"
        className="looks-sets"
        value={look.icons}
        onChange={(now) => {
          const set = sets.find(({ id }) => id === now)?.id
          if (set) onLook({ ...look, icons: set })
        }}
      >
        {sets.map(({ id, name, says }) => (
          <RadioField key={id} value={id} aria-describedby={describedBy} className="looks-set-field">
            <RadioButton className="looks-set">
              {({ isSelected }) => (
                <>
                  <span className="looks-set-head">
                    <span><strong>{name}</strong><span className="looks-quiet looks-small">{says}</span></span>
                    {isSelected && <span className="looks-this"><Icon name="check" size={17} />This one</span>}
                  </span>
                  <IconsProvider set={id}><SidePicture /></IconsProvider>
                </>
              )}
            </RadioButton>
          </RadioField>
        ))}
        {why}
      </RadioGroup>
      <div className="looks-rows" data-setting="row-height">
        <strong>Height of a row</strong>
        <Segments
          label="Height of a row"
          value={look.rows}
          onChange={(to) => {
            onLook({ ...look, rows: to })
          }}
          choices={[{ id: 'roomy', name: 'Roomy' }, { id: 'compact', name: 'Tight' }]}
          off={off}
        />
        <span className="looks-quiet">Tight shows about a third more issues.</span>
      </div>
    </div>
  )
}
