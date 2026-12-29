import { Icon } from '../icons/icon.tsx'
import { icons, type IconName } from '../icons/icons.ts'
import { IconsProvider, iconSets } from '../icons/ink.tsx'
import { useLook } from '../theme/look.ts'
import { themes, type Color } from '../theme/palettes.ts'
import { asked } from './asked.ts'
import './gallery.css'

const names = Object.keys(icons) as IconName[]
const sizes = [16, 18, 24] as const
/** Every ground that a part has, and what stands on it. */
const grounds: readonly (readonly [ground: Color, on: Color])[] = [
  ['panel', 'ink'],
  ['side', 'ink'],
  ['card', 'mut'],
  ['well', 'mut'],
  ['sel', 'ink'],
  ['soft', 'ink'],
  ['acc', 'onacc'],
  ['stuck', 'panel'],
]

/** Every icon in every set, light and dark, in one picture: `gallery.html?only=icons`. */
export function IconSets() {
  const look = asked()
  useLook(look)
  const theme = themes.find(({ id }) => id === look.theme) ?? themes[0]
  return (
    <main className="icon-sheets" tabIndex={-1}>
      <h1>Gallery: every icon in every set</h1>
      {(['light', 'dark'] as const).map((side) => (
        <section key={side} className="icon-sheet" data-theme={`${theme.id}-${side}`}>
          <h2>
            {theme.name}, {side}
          </h2>
          <div className="icon-sheet-row icon-sheet-names">
            <span />
            {names.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          {grounds.map(([ground, on]) => (
            <div
              key={ground}
              className="icon-sheet-ground"
              data-ground={ground}
              style={{ background: `var(--${ground})`, color: `var(--${on})`, '--ko': `var(--${ground})` } as object}
            >
              {iconSets.map((set) => (
                <IconsProvider key={set} set={set}>
                  {sizes.map((size) => (
                    <div key={size} className="icon-sheet-row" data-set={set}>
                      <small>
                        {set} {size}, {on} on {ground}
                      </small>
                      {names.map((name) => (
                        <Icon key={name} name={name} size={size} />
                      ))}
                    </div>
                  ))}
                </IconsProvider>
              ))}
            </div>
          ))}
        </section>
      ))}
    </main>
  )
}
