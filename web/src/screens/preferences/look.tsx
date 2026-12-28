import { RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../../icons/icon.tsx'
import { useOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { fonts } from '../../theme/fonts.ts'
import type { Look, RowHeight } from '../../theme/look.ts'
import { themes } from '../../theme/palettes.ts'
import { PreferencesColumn, PreferencesHead, Setting, type PreferencesPages, type Saving, type Written } from './head.tsx'

export interface PreferencesLookProps {
  pages: PreferencesPages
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

/** Preferences, how the app looks. */
export function PreferencesLook({ pages, saving, written, look, onLook, rowHeight, onRowHeight, off }: PreferencesLookProps) {
  return (
    <div className="prefs">
      <PreferencesHead on="look" pages={pages} saving={saving} written={written} />
      <PreferencesColumn label="Preferences, Appearance" place="preferences-look">
        <Setting name="Theme" hint="Every theme has a light and a dark side.">
          <Themes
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
              { id: 'mac', name: 'Like my Mac' },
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
        <Setting name="Height of a row">
          <Segments
            label="Height of a row"
            value={rowHeight}
            onChange={onRowHeight}
            choices={[
              { id: 'roomy', name: 'Roomy' },
              { id: 'compact', name: 'Compact' },
            ]}
            off={off}
          />
        </Setting>
      </PreferencesColumn>
    </div>
  )
}

interface ThemesProps {
  value: string
  onChange: (theme: string) => void
  off: string | undefined
}

/** Each theme as a small picture of the window, half in the light and half in the dark. */
function Themes({ value, onChange, off }: ThemesProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <RadioGroup
      {...whileOff}
      isReadOnly={isOff}
      aria-label="Theme"
      orientation="horizontal"
      className="prefs-themes"
      value={value}
      onChange={onChange}
    >
      {themes.map(({ id, name }) => (
        <RadioField key={id} value={id} aria-describedby={describedBy} className="prefs-theme-field">
          <RadioButton className="prefs-theme">
            {({ isSelected }) => (
              <>
                <span className="prefs-halves" aria-hidden="true">
                  <Half theme={`${id}-light`} />
                  <Half theme={`${id}-dark`} />
                </span>
                <span className="prefs-theme-name">
                  {name}
                  {isSelected && <Icon name="check" size={16} color="acc" />}
                </span>
              </>
            )}
          </RadioButton>
        </RadioField>
      ))}
      {why}
    </RadioGroup>
  )
}

/** With `data-theme` it has the colors of that side, whatever the page around it wears. */
function Half({ theme }: { theme: string }) {
  return (
    <span className="prefs-half" data-theme={theme}>
      <span className="prefs-half-side">
        <i />
        <i />
      </span>
      <span className="prefs-half-page">
        <i />
        <i />
        <span>
          <b />
          <b />
          <b />
        </span>
      </span>
    </span>
  )
}
