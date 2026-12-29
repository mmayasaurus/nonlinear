import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import { themes } from '../../theme/palettes.ts'
import { PreferencesHead, type Saving, type Written } from '../preferences/head.tsx'
import { ThemeTiles, type Tile } from '../preferences/theme-tiles.tsx'
import { useSmallWindow } from '../shell/sidebar.tsx'
import type { OwnFont, SavedLook, Side, WholeLook } from '../yours/made-of.ts'
import { OwnColors } from './colors.tsx'
import { Fonts } from './fonts.tsx'
import { IconsAndRows } from './icons.tsx'
import { LooksList, SaveLook } from './looks-list.tsx'
import { Preview } from './preview.tsx'
import { chooseSaved, nameOfLook, useMoreContrast, useSide, wearing, withBothSides } from './wear.ts'
import './appearance.css'

export type AppearancePart = 'colors' | 'fonts' | 'icons'

/** So long the hand has to rest, in milliseconds, until a color that is dragged is sent. */
const RESTS = 500

export interface AppearanceProps {
  saving: Saving
  written?: Written | undefined
  /** The part of the page that is open. */
  part: AppearancePart
  onPart: (part: AppearancePart) => void
  /** The look as the server has it. */
  look: WholeLook
  /** The saved look that was put on last, if there is one. */
  on: number | null
  saved: readonly SavedLook[]
  own: readonly OwnFont[]
  /** Every step of a change, also while a color is dragged: the window wears it at once. `null`: what
      the server has. */
  onWear: (look: WholeLook | null) => void
  /** What the look is from now on. `on`: the saved one that it comes from. */
  onLook: (look: WholeLook, on: number | null) => void
  /** With both sides. `then`: once the server has it, and not before. */
  onSave: (name: string, look: WholeLook, then: () => void) => void
  isSaving?: boolean
  saveRefused?: string | undefined
  onName: (id: number, name: string) => void
  onTrash: (look: SavedLook) => void
  onAddFont: (file: File) => void
  isAddingFont?: boolean
  fontRefused?: { file: string; why: string } | null
  off?: string | undefined
}

/** Preferences, Appearance: theme and colors, fonts, icons and rows, and the looks that were saved. */
export function Appearance(props: AppearanceProps) {
  const { saving, written, part, onPart, saved, on, own, off } = props
  /** What was changed here and hasn't come back yet. */
  const [draft, setDraft] = useState<WholeLook | null>(null)
  const look = draft ?? props.look
  /** What the server had when that was begun. When that changes, the server has the last word. */
  const [seen, setSeen] = useState({ look: props.look, saving })
  if (seen.look !== props.look || seen.saving !== saving) {
    setSeen({ look: props.look, saving })
    if (seen.look !== props.look || saving === 'failed') setDraft(null)
  }
  const waits = useRef<{ timer: ReturnType<typeof setTimeout>; look: WholeLook; on: number | null } | null>(null)
  const drop = () => {
    if (waits.current) clearTimeout(waits.current.timer)
    waits.current = null
  }
  const wear = (next: WholeLook) => {
    setDraft(next)
    props.onWear(next)
    drop()
    const send = () => {
      waits.current = null
      props.onLook(next, on)
    }
    waits.current = { timer: setTimeout(send, RESTS), look: next, on }
  }
  const set = (next: WholeLook, from: number | null = on) => {
    drop()
    setDraft(next)
    props.onWear(next)
    props.onLook(next, from)
  }
  // Whoever leaves the page in the middle of a drag means what they see.
  const leave = useEffectEvent(() => {
    const { current } = waits
    drop()
    if (current) props.onLook(current.look, current.on)
  })
  useEffect(() => () => { leave() }, [])
  // The server said no, or somebody else chose another one: the window wears that.
  const lets = useEffectEvent(() => {
    if (draft === null) props.onWear(null)
  })
  useEffect(() => {
    lets()
  }, [draft])

  const shown = useSide(look.mode)
  const moreContrast = useMoreContrast()
  const [side, setSide] = useState<Side | null>(null)
  const edited = side ?? shown
  const isSmall = useSmallWindow()
  const { name, id } = nameOfLook(look, saved, on)
  const isAsSaved = saved.some((one) => one.name === name)
  const choose = ({ id: to, name: called, look: its }: SavedLook) => {
    const before = look
    const wasOn = on
    set(chooseSaved(look, its), to)
    // Colors that nobody saved would be gone.
    if (!isAsSaved && look.own[its.theme] !== undefined) {
      toast({
        text: `${called} is on`,
        note: `Your colors for ${themes.find((one) => one.id === its.theme)?.name ?? 'this theme'} weren’t saved as a look.`,
        action: { name: 'Undo', icon: 'undo', onPress: () => { set(before, wasOn) } },
        onlyWayBack: true,
      })
    }
  }
  const save = (
    <SaveLook
      taken={saved.map((one) => one.name)}
      isSaving={props.isSaving ?? false}
      refused={props.saveRefused}
      off={off}
      onSave={(called, then) => {
        props.onSave(called, withBothSides(look), then)
      }}
    />
  )
  return (
    <div className="prefs looks">
      <PreferencesHead on="look" saving={saving} written={written} />
      <div className="looks-bar">
        <Segments
          label="Parts of Appearance"
          size="medium"
          value={part}
          onChange={onPart}
          choices={[{ id: 'colors', name: 'Theme and colors', icon: 'brush' }, { id: 'fonts', name: 'Fonts', icon: 'text' }, { id: 'icons', name: 'Icons and rows', icon: 'star' }]}
        />
        <span className="looks-bar-end">
          {!isSmall && <span className="looks-quiet">Your look</span>}
          <LooksList name={name} saved={saved} on={isAsSaved ? id : null} own={own} onChoose={choose} onName={props.onName} onTrash={props.onTrash} save={isSmall && save} off={off} />
          {!isSmall && save}
        </span>
      </div>
      <Scroller label="Preferences, Appearance" className="looks-scroll">
        {part === 'fonts' && (
          <Fonts look={look} onLook={set} own={own} onAddFont={props.onAddFont} isAdding={props.isAddingFont ?? false} refused={props.fontRefused ?? null} isSmall={isSmall} off={off} />
        )}
        {part === 'icons' && <IconsAndRows look={look} onLook={set} off={off} />}
        {part === 'colors' && (
          <div className="looks-both">
            <div className="looks-left">
              <section className="looks-section" aria-label="Theme">
                <div className="looks-section-head">
                  <h2>Theme</h2>
                  <Segments
                    label="Light or dark"
                    value={look.mode}
                    onChange={(mode) => {
                      setSide(null)
                      set({ ...look, mode })
                    }}
                    choices={[{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }, { id: 'mac', name: 'Match this Mac' }]}
                    off={off}
                  />
                </div>
                <p className="looks-quiet">Every theme has a light and a dark side. A star means that you made it.</p>
                <ThemeTiles
                  tiles={tilesOf(saved, own)}
                  value={id === null || !isAsSaved ? `theme ${look.theme}` : `look ${String(id)}`}
                  onChange={(to) => {
                    const its = saved.find((one) => `look ${String(one.id)}` === to)
                    if (its) choose(its)
                    else set({ ...look, theme: to.slice('theme '.length) }, null)
                  }}
                  off={off}
                />
              </section>
              <OwnColors
                look={look}
                name={name.replace(/, changed$/, '')}
                shown={shown}
                side={edited}
                onSide={setSide}
                onWear={wear}
                onLook={set}
                isSmall={isSmall}
                off={off}
              />
            </div>
            {!isSmall && (
              <div className="looks-right">
                {edited !== shown && (
                  <p className="looks-which"><Icon name={edited === 'dark' ? 'moon' : 'sun'} size={17} />This is the {edited} side</p>
                )}
                <Preview
                  wears={wearing(look, edited, moreContrast, own)}
                  label={edited === shown ? 'How it looks' : `How the ${edited} side looks`}
                  isTight={look.rows === 'compact'}
                />
              </div>
            )}
          </div>
        )}
      </Scroller>
    </div>
  )
}

/** The themes that come with the app, and behind them the looks that somebody saved. */
function tilesOf(saved: readonly SavedLook[], own: readonly OwnFont[]): Tile[] {
  const half = (look: WholeLook, side: Side) => {
    const { theme, style } = wearing(look, side, false, own)
    return { theme, style }
  }
  return [
    ...themes.map(({ id, name }) => ({ id: `theme ${id}`, name, light: { theme: `${id}-light` }, dark: { theme: `${id}-dark` } })),
    ...saved.map(({ id, name, look }) => ({ id: `look ${String(id)}`, name, isMine: true, light: half(look, 'light'), dark: half(look, 'dark') })),
  ]
}
