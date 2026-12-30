import type { CSSProperties } from 'react'
import { RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../../icons/icon.tsx'
import { useOff } from '../../parts/off.tsx'
import { Title } from '../../parts/title.tsx'
import './preferences.css'

/** One side of a theme. `style`: the colors that somebody changed on it. */
export interface HalfLook {
  /** For `data-theme`, such as `fleece-light`. */
  theme: string
  style?: CSSProperties
}

export interface Tile {
  id: string
  name: string
  /** Somebody made it themselves: it gets a star. */
  isMine?: boolean
  light: HalfLook
  dark: HalfLook
}

interface ThemeTilesProps {
  tiles: readonly Tile[]
  value: string
  onChange: (id: string) => void
  off?: string | undefined
}

/** Each theme as a small picture of the window, half in the light and half in the dark. */
export function ThemeTiles({ tiles, value, onChange, off }: ThemeTilesProps) {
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
      {tiles.map(({ id, name, isMine = false, light, dark }) => (
        <RadioField key={id} value={id} aria-describedby={describedBy} className="prefs-theme-field">
          <RadioButton className="prefs-theme">
            {({ isSelected }) => (
              <>
                <span className="prefs-halves" aria-hidden="true">
                  <Half {...light} />
                  <Half {...dark} />
                </span>
                <span className="prefs-theme-name">
                  {isMine ? (
                    <span className="prefs-theme-mine">
                      <Icon name="star" size={15} color="mut" label="Yours:" />
                      <Title lines={1}>{name}</Title>
                    </span>
                  ) : (
                    name
                  )}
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
function Half({ theme, style }: HalfLook) {
  return (
    <span className="prefs-half" data-theme={theme} style={style}>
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
