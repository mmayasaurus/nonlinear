import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { changed } from '../../theme/derive.ts'
import { themes } from '../../theme/palettes.ts'
import { PreferencesHead, type Saving, type Written } from '../preferences/head.tsx'
import { ThemeTiles, type Tile } from '../preferences/theme-tiles.tsx'
import { useSmallWindow } from '../shell/sidebar.tsx'
import type { OwnFont, SavedLook, Side, WholeLook } from '../yours/made-of.ts'
import { OwnColors, type Moved, type Notes } from './colors.tsx'
import { Fonts, type BadFont } from './fonts.tsx'
import { IconsAndRows } from './icons.tsx'
import { LooksList, SaveLook } from './looks-list.tsx'
import { Preview } from './preview.tsx'
import { useWayBack } from './way-back.ts'
import { chooseSaved, losesColors, nameOfLook, ownOf, themeAlone, useMoreContrast, useSide, wearing, withBothSides, withOwn } from './wear.ts'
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
  /** Every step of a change, also while a color is moved: the window wears it at once. `null`: what
      the server has, also when this page is left. */
  onWear: (look: WholeLook | null) => void
  /** What the look is from now on. `on`: the saved one that it comes from. */
  onLook: (look: WholeLook, on: number | null) => void
  /** With both sides. `then`: once the server has it, and not before. */
  onSave: (name: string, look: WholeLook, then: () => void) => void
  isSaving?: boolean
  saveRefused?: string | undefined
  /** `from`: the name that it had, as it was seen here. */
  onName: (id: number, name: string, from: string) => void
  onTrash: (look: SavedLook) => void
  /** All that were chosen or dropped at once and can be fonts. Files of one family are one font. */
  onAddFont: (files: readonly File[]) => void
  isAddingFont?: boolean
  /** The files that the core couldn't use. A new list for each no. */
  fontRefused?: readonly BadFont[]
  off?: string | undefined
}

const none: readonly BadFont[] = []
const nameOfTheme = (theme: string) => themes.find(({ id }) => id === theme)?.name ?? 'this theme'
const withMoved = (look: WholeLook, { side, color, hex }: Moved) => withOwn(look, side, changed(ownOf(look, side), color, hex))

/** Preferences, Appearance: theme and colors, fonts, icons and rows, and the looks that were saved. */
export function Appearance(props: AppearanceProps) {
  const { saving, written, part, onPart, saved, own, off } = props
  /** What was changed here and hasn't come back yet, and the saved look that it comes from. */
  const [draft, setDraft] = useState<{ look: WholeLook; on: number | null } | null>(null)
  const on = draft ? draft.on : props.on
  /** The one color that somebody moves right now. It isn't sent yet. */
  const [moved, setMoved] = useState<Moved | null>(null)
  const base = draft?.look ?? props.look
  // It goes on top of whatever is there, also of what another window chose in the middle of it.
  const look = useMemo(() => (moved ? withMoved(base, moved) : base), [base, moved])
  /** What the server had when that was begun. When that changes, the server has the last word. */
  const [seen, setSeen] = useState({ look: props.look, saving })
  if (seen.look !== props.look || seen.saving !== saving) {
    setSeen({ look: props.look, saving })
    if (seen.look !== props.look || saving === 'failed') setDraft(null)
  }
  const set = (next: WholeLook, from: number | null = on) => {
    setDraft({ look: next, on: from })
    setMoved(null)
    props.onLook(next, from)
  }
  const move = (next: Moved) => {
    // Another color begins: the one before is done.
    if (moved && (moved.color !== next.color || moved.side !== next.side)) set(look)
    setMoved(next)
  }
  const send = useEffectEvent(() => { set(look) })
  useEffect(() => {
    // What is moved when the server goes away stays, and goes out once it is back.
    if (!moved || off !== undefined) return
    const timer = setTimeout(() => { send() }, RESTS)
    return () => { clearTimeout(timer) }
  }, [moved, off])
  // The window wears each step. Once there is nothing of its own here, it wears what the server has.
  const isOwn = draft !== null || moved !== null
  const wear = useEffectEvent(() => { props.onWear(isOwn ? look : null) })
  useLayoutEffect(() => { wear() }, [look, isOwn])
  // Whoever leaves the page in the middle of a move means what they see.
  const leave = useEffectEvent(() => {
    if (moved) props.onLook(look, on)
    props.onWear(null)
  })
  useEffect(() => () => { leave() }, [])

  /** As it is now, for an Undo that comes later. */
  const now = useRef({ look, on })
  useLayoutEffect(() => {
    now.current = { look, on }
  })
  const offerBack = useWayBack((change) => {
    const { look: to, on: from } = change(now.current)
    set(to, from)
  }, off)
  const [notes, setNotes] = useState<Notes>({ kept: null, mended: null })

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
    if (losesColors(look, its, saved)) {
      offerBack(`${called} is on`, `Your colors for ${nameOfTheme(its.theme)} weren’t saved as a look.`, ({ look: { mode } }) => ({ look: { ...before, mode }, on: wasOn }))
    }
  }
  const toTheme = (its: Side) => {
    const { theme } = look
    const own = ownOf(look, its)
    set(withOwn(look, its, {}))
    offerBack(`${nameOfTheme(theme)} has its own colors again`, `The colors that you picked for the ${its} side are off.`, ({ look: to, on: since }) => ({ look: { ...withOwn({ ...to, theme }, its, own), theme: to.theme }, on: since }))
  }
  const toOneFont = () => {
    const { app, ...parts } = look.fonts
    const count = Object.keys(parts).length
    set({ ...look, fonts: app ? { app } : {} })
    offerBack('One font is everywhere now', `${String(count)} ${count === 1 ? 'part' : 'parts'} had one of ${count === 1 ? 'its' : 'their'} own.`, ({ look: to, on: since }) => ({ look: { ...to, fonts: { ...parts, ...to.fonts } }, on: since }))
  }
  const save = (
    <SaveLook
      taken={[...saved, ...themes].map((one) => one.name)}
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
          <Fonts look={look} onLook={set} own={own} onAddFont={props.onAddFont} isAdding={props.isAddingFont ?? false} refused={props.fontRefused ?? none} onOneFont={toOneFont} isSmall={isSmall} off={off} />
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
                    const theme = to.slice('theme '.length)
                    if (its) choose(its)
                    // The theme below the saved look that is on: that look comes off. It is saved, so nothing is lost.
                    else set(isAsSaved && theme === look.theme ? themeAlone(look) : { ...look, theme }, null)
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
                onMove={move}
                onLook={set}
                onPlain={toTheme}
                notes={notes}
                onNotes={setNotes}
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
