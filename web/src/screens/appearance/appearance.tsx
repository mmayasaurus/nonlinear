import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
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
import { useNotSaved, useStay } from '../yours/not-saved.ts'
import { useWayBack } from './way-back.ts'
import { chooseSaved, lostBy, nameOfLook, ownOf, saidLost, themeAlone, useMoreContrast, useSide, wearing, withBothSides, withOwn } from './wear.ts'
import './appearance.css'

export type AppearancePart = 'colors' | 'fonts' | 'icons'

/** So long the hand has to rest, in milliseconds, until a color that is dragged is sent. */
const RESTS = 500

export interface AppearanceProps {
  saving: Saving | undefined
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
  /** This page is left with a color that was picked, while the server is away. Keep it, and do it to the look as
      that is once the server answers again. It goes to the theme that it was picked for. */
  onLater: (change: (look: WholeLook) => WholeLook) => void
  /** The whole look is about to be set anew from outside. A color that is moved here and wasn't sent would go on top
      of that, so it goes. */
  isSetAnew?: boolean
  /** With both sides. `then`: once the server has it, and not before. */
  onSave: (name: string, look: WholeLook, then: () => void) => void
  isSaving?: boolean
  saveRefused?: string | undefined
  /** The name for a new look was changed, and the field for it was closed. */
  onSaveChanged?: (() => void) | undefined
  onSaveClosed?: (() => void) | undefined
  /** `from`: the name that it had, as it was seen here. */
  onName: (id: number, name: string, from: string) => void
  onTrash: (look: SavedLook) => void
  /** All that were chosen or dropped at once and can be fonts. Files of one family are one font. */
  onAddFont: (files: readonly File[]) => void
  isAddingFont?: boolean
  /** The files that the core couldn't use. A new list for each no. */
  fontRefused?: readonly BadFont[]
  /** Without these two there is no list of one's own fonts. */
  onFontName?: ((id: number, name: string) => void) | undefined
  onFontTrash?: ((font: OwnFont) => void) | undefined
  off?: string | undefined
}

const none: readonly BadFont[] = []
const nameOfTheme = (theme: string) => themes.find(({ id }) => id === theme)?.name ?? 'this theme'
/** Each color goes to the theme that it was picked for. Which one is on stays. */
const withMoved = (look: WholeLook, all: readonly Moved[]) => all.reduce((now, { side, color, hex, theme }) => {
  const its = { ...now, theme }
  return { ...withOwn(its, side, changed(ownOf(its, side), color, hex)), theme: look.theme }
}, look)
const noneMoved: readonly Moved[] = []

/** Preferences, Appearance: theme and colors, fonts, icons and rows, and the looks that were saved. */
export function Appearance(props: AppearanceProps) {
  const { saving, written, part, onPart, saved, own, off } = props
  /** What was changed here and hasn't come back yet, and the saved look that it comes from. */
  const [draft, setDraft] = useState<{ look: WholeLook; on: number | null } | null>(null)
  const on = draft ? draft.on : props.on
  /** The color that somebody moves right now. It isn't sent yet. While the server is away there can be more than one. */
  const [moved, setMoved] = useState(noneMoved)
  const base = draft?.look ?? props.look
  // It goes on top of whatever is there, also of what another window chose in the middle of it.
  const look = useMemo(() => withMoved(base, moved), [base, moved])
  /** What the server had when that was begun. When that changes, the server has the last word. */
  const [seen, setSeen] = useState({ look: props.look, saving, isSetAnew: props.isSetAnew })
  if (seen.look !== props.look || seen.saving !== saving || seen.isSetAnew !== props.isSetAnew) {
    setSeen({ look: props.look, saving, isSetAnew: props.isSetAnew })
    if (props.isSetAnew) setMoved(noneMoved)
    if (seen.look !== props.look || saving === 'failed') setDraft(null)
  }
  const set = (next: WholeLook, from: number | null = on) => {
    setDraft({ look: next, on: from })
    setMoved(noneMoved)
    props.onLook(next, from)
  }
  const move = (next: Moved) => {
    const others = moved.filter(({ side: on, color, theme }) => color !== next.color || on !== next.side || theme !== next.theme)
    // Another color begins: the one before is done.
    if (others.length > 0 && off === undefined) {
      set(look)
      setMoved([next])
    } else setMoved([...others, next])
  }
  const send = useEffectEvent(() => { set(look) })
  useStay(() => moved.length > 0 && off !== undefined, 'Wait for Nonlinear to respond so it can save your colors.')
  useLayoutEffect(() => {
    // What is moved when the server goes away stays, and goes out once it is back.
    if (moved.length === 0 || off !== undefined) return
    const timer = setTimeout(() => { send() }, RESTS)
    // Send before the store answers the Mac, even if the hand hasn't rested yet.
    const flush = (event: Event) => {
      if ((event as CustomEvent<{ how: string }>).detail.how === 'stayed') return
      clearTimeout(timer)
      send()
    }
    window.addEventListener('nonlinear:leaving', flush, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('nonlinear:leaving', flush, true)
    }
  }, [moved, off])
  // ⌘Z takes back what was changed last, and that is the color that is only here. Before the window hears of the key.
  const paneActive = usePaneActive()
  const onUndoKey = useEffectEvent((event: KeyboardEvent) => {
    if (!paneActive) return
    const isWriting = event.target instanceof HTMLInputElement && event.target.type !== 'range'
    if (event.key.toLowerCase() !== 'z' || !event.metaKey || event.shiftKey || event.ctrlKey || event.altKey || isWriting) return
    event.preventDefault()
    setMoved(noneMoved)
  })
  const isMoving = moved.length > 0
  useEffect(() => {
    if (!isMoving) return
    window.addEventListener('keydown', onUndoKey, true)
    return () => { window.removeEventListener('keydown', onUndoKey, true) }
  }, [isMoving])
  // The window wears each step. Once there is nothing of its own here, it wears what the server has.
  const isOwn = draft !== null || moved.length > 0
  const wear = useEffectEvent(() => { props.onWear(isOwn ? look : null) })
  useLayoutEffect(() => { wear() }, [look, isOwn])
  // Whoever leaves the page in the middle of a move means what they see.
  const leave = useEffectEvent(() => {
    if (moved.length > 0) {
      if (off === undefined) props.onLook(look, on)
      else {
        props.onLater((its) => withMoved(its, moved))
        toast({ text: `Your ${moved.length === 1 ? 'color will be' : 'colors will be'} saved when Nonlinear responds.`, icon: 'brush' })
      }
    }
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
  }, off, look, on)
  /** The name for a new look, and the one that was sent last. */
  const [newName, setNewName] = useState('')
  const sentName = useRef<string | null>(null)
  useNotSaved(() => (props.isSaving && newName.trim() === sentName.current ? null : { words: newName, why: off === undefined ? 'You left before your look was saved.' : `${off}.` }),
    'Choose “Save look” or clear the look name.')
  const [notes, setNotes] = useState<Notes>({ kept: null, mended: null })

  const shown = useSide(look.mode)
  const moreContrast = useMoreContrast()
  const [side, setSide] = useState<Side | null>(null)
  const edited = side ?? shown
  const isSmall = useSmallWindow()
  const { name, id, isAsSaved } = nameOfLook(look, saved, on)
  /** Changes the look, and offers to take exactly that back. */
  const setWithUndo = (next: WholeLook, from: number | null, text: string, note: string) => {
    set(next, from)
    offerBack(text, note, { before: { look, on }, after: { look: next, on: from } })
  }
  const choose = ({ id: to, name: called, look: its }: SavedLook) => {
    const next = chooseSaved(look, its)
    // What nobody saved would be gone.
    const lost = lostBy(look, its, saved, on)
    if (lost.length > 0) setWithUndo(next, to, `${called} is on`, saidLost(lost))
    else set(next, to)
  }
  const toTheme = (its: Side) => {
    setWithUndo(withOwn(look, its, {}), on, `Restored the default colors for ${nameOfTheme(look.theme)}`, `Your custom ${its} colors are off.`)
  }
  const toOneFont = () => {
    const { app, ...parts } = look.fonts
    const count = Object.keys(parts).length
    setWithUndo({ ...look, fonts: app ? { app } : {} }, on, 'One font now applies everywhere', `${String(count)} ${count === 1 ? 'area had its own font' : 'areas had their own fonts'}.`)
  }
  const preview = part === 'colors' && (
    <Preview
      wears={wearing(look, edited, moreContrast, own)}
      label={isSmall || edited !== shown ? `Preview in ${edited} mode` : 'How it looks'}
      isTight={look.rows === 'compact'}
    />
  )
  const save = (
    <SaveLook
      name={newName}
      onType={setNewName}
      taken={[...saved, ...themes].map((one) => one.name)}
      isSaving={props.isSaving ?? false}
      refused={props.saveRefused}
      onChanged={props.onSaveChanged}
      onClosed={() => {
        // Then the window has the name, and tells of it if it can't be saved.
        if (props.isSaving && newName.trim() === sentName.current) setNewName('')
        props.onSaveClosed?.()
      }}
      off={off}
      onSave={(called, then) => {
        sentName.current = called
        // Before the look that has it is saved.
        if (moved.length > 0) set(look)
        props.onSave(called, withBothSides(look), then)
      }}
    />
  )
  return (
    <div className="prefs looks">
      <PreferencesHead on="look" saving={saving === 'saved' && (moved.length > 0 || props.isAddingFont) ? (off === undefined ? 'saving' : undefined) : saving} written={written} />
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
          <Fonts look={look} onLook={set} own={own} onAddFont={props.onAddFont} isAdding={props.isAddingFont ?? false} refused={props.fontRefused ?? none} onName={props.onFontName} onTrash={props.onFontTrash} onOneFont={toOneFont} isSmall={isSmall} off={off} />
        )}
        {part === 'icons' && <IconsAndRows look={look} onLook={set} off={off} />}
        {part === 'colors' && (
          <div className="looks-both">
            <div className="looks-left">
              <section className="looks-section" aria-label="Theme">
                <div className="looks-section-head">
                  <h2>Theme</h2>
                  <div data-setting="light-or-dark"><Segments
                    label="Light or dark"
                    value={look.mode}
                    onChange={(mode) => {
                      setSide(null)
                      set({ ...look, mode })
                    }}
                    choices={[{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }, { id: 'mac', name: 'Match my Mac' }]}
                    off={off}
                  /></div>
                </div>
                <p className="looks-quiet">Every theme has light and dark modes. A star marks themes you created.</p>
                <div data-setting="theme"><ThemeTiles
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
                /></div>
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
                preview={preview}
                off={off}
              />
            </div>
            {!isSmall && (
              <div className="looks-right">
                {edited !== shown && (
                  <p className="looks-which"><Icon name={edited === 'dark' ? 'moon' : 'sun'} size={17} />Preview in {edited} mode</p>
                )}
                {preview}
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
