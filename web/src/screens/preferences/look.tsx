import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { fonts } from '../../theme/fonts.ts'
import type { Look, RowHeight } from '../../theme/look.ts'
import { themes } from '../../theme/palettes.ts'
import { ThemeTiles } from './theme-tiles.tsx'
import { Section, Setting } from '../settings/section.tsx'
import { PreferencesColumn, PreferencesHead, type Saving, type Written } from './head.tsx'

export interface PreferencesLookProps {
  saving: Saving | undefined
  /** The owner's name, if it is written on the first page and the server doesn't have it. */
  written: Written | undefined
  look: Look
  /** Give it back at once, and to `useLook` too: the page wears it while it is saved. */
  onLook: (look: Look) => void
  rowHeight: RowHeight
  onRowHeight: (height: RowHeight) => void
  off?: string | undefined
}

/** How the app looks, with only a few choices. Only the gallery shows it. */
export function PreferencesLook({ saving, written, look, onLook, rowHeight, onRowHeight, off }: PreferencesLookProps) {
  return (
    <div className="prefs">
      <PreferencesHead on="appearance" saving={saving} written={written} />
      <PreferencesColumn label="Settings, Appearance" place="preferences-look"><Section label="Appearance">
        <Setting name="Theme" hint="Each theme has a light and a dark version." wide>
          <ThemeTiles
            tiles={themes.map(({ id, name }) => ({ id, name, light: { theme: `${id}-light` }, dark: { theme: `${id}-dark` } }))}
            value={look.theme}
            onChange={(theme) => {
              onLook({ ...look, theme })
            }}
            off={off}
          />
        </Setting>
        <Setting name="Light or dark">
          <Segments
            label="Light or dark"
            value={look.mode}
            onChange={(mode) => {
              onLook({ ...look, mode })
            }}
            choices={[
              { id: 'light', name: 'Light' },
              { id: 'dark', name: 'Dark' },
              { id: 'mac', name: 'Match my Mac' },
            ]}
            off={off}
          />
        </Setting>
        <Setting
          name="Font"
          {...(look.font === fonts[0].id && { hint: 'This one was made to be easy to read.' })}
        >
          <div className="prefs-font">
            <Picker
              label="Font"
              look="field"
              size="medium"
              none="Choose a font"
              value={look.font}
              onChange={(font) => {
                onLook({ ...look, font })
              }}
              choices={fonts}
              off={off}
            />
          </div>
        </Setting>
        <Setting name="Row height">
          <Segments
            label="Row height"
            value={rowHeight}
            onChange={onRowHeight}
            choices={[
              { id: 'roomy', name: 'Roomy' },
              { id: 'compact', name: 'Compact' },
            ]}
            off={off}
          />
        </Setting>
      </Section></PreferencesColumn>
    </div>
  )
}
