import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { ColorArea } from 'react-aria-components/ColorArea'
import { ColorField } from 'react-aria-components/ColorField'
import { parseColor, type Color as Picked } from 'react-aria-components/ColorPicker'
import { ColorSlider, SliderTrack } from 'react-aria-components/ColorSlider'
import { ColorThumb } from 'react-aria-components/ColorThumb'
import { Input } from 'react-aria-components/Input'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useOff } from '../../parts/off.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import { changed, type Own } from '../../theme/derive.ts'
import { fix } from '../../theme/fix.ts'
import { themes, type Color } from '../../theme/palettes.ts'
import type { Side, WholeLook } from '../yours/made-of.ts'
import { capital } from '../planning/words.ts'
import { useNotSaved } from '../yours/not-saved.ts'
import { fixedWords, looked, troubled, wells } from './readable.ts'
import { baseOf, colorsOf, other, ownOf, withOwn } from './wear.ts'

/** One color on its way: somebody still picks it. */
export interface Moved {
  side: Side
  color: Color
  hex: string
  /** The theme that it was picked for. Another window can put on another one before it is sent. */
  theme: string
}

/** What somebody said to the note about colors that can't be read. It is kept by the page, so that it
    is still so after a look at another part of it. */
export interface Notes {
  /** The colors that somebody keeps although they can't be read well. */
  kept: string | null
  /** What was mended, and how it was before. Only as long as nothing else changes. */
  mended: { after: string; words: string; before: Own } | null
}

interface OwnColorsProps {
  look: WholeLook
  /** What the look is called, without "changed". */
  name: string
  /** The side that the window shows. */
  shown: Side
  /** The side that is being changed. */
  side: Side
  onSide: (side: Side) => void
  /** Each step while somebody still picks. */
  onMove: (moved: Moved) => void
  /** This is what they mean. */
  onLook: (look: WholeLook) => void
  /** Takes all colors off that somebody picked for this side. */
  onPlain: (side: Side) => void
  notes: Notes
  onNotes: (notes: Notes) => void
  /** There is no room beside the colors, so the picker hangs on the one that is pressed. */
  isSmall: boolean
  preview: ReactNode
  off?: string | undefined
}

function SmallPreview({ side, children }: { side: Side; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const label = `Preview in ${side} mode`
  return (
    <>
      <Button look="quiet" label={label} icon={side === 'dark' ? 'moon' : 'sun'} onPress={() => { setOpen(true) }}>Preview</Button>
      <Dialog title={label} isOpen={open} onClose={() => { setOpen(false) }} close="Close preview">{children}</Dialog>
    </>
  )
}

/** Nine colors of one's own, for the light side of a theme and for its dark one. */
export function OwnColors({ look, name, shown, side, onSide, onMove, onLook, onPlain, notes, onNotes, isSmall, preview, off }: OwnColorsProps) {
  const [at, setAt] = useState<Color>('acc')
  const [isOpen, setOpen] = useState(false)
  const well = useRef<HTMLDivElement>(null)
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const { onFocus, onBlur, ...around } = whileOff
  const colors = colorsOf(look, side)
  const { colors: bad } = troubled(colors)
  const own = ownOf(look, side)
  const isPlain = Object.keys(own).length === 0
  const pick = (hex: string, isDone: boolean) => {
    if (isDone) onLook(withOwn(look, side, changed(own, at, hex)))
    else onMove({ side, color: at, hex, theme: look.theme })
  }
  const picker = (
    <Picker
      key={`${at} ${side}`}
      name={wells.find(({ id }) => id === at)?.name ?? ''}
      value={colors[at]}
      says={looked(at, colors)}
      onPick={pick}
      off={off}
    />
  )
  const anchor = {
    get current() {
      return well.current?.querySelector(`[data-well=${at}]`) ?? null
    },
  }
  const says = isSmall && side === shown
    ? 'Press a color to change it.'
    : side === shown
      ? `Editing ${name} in ${side} mode. ${capital(other(side))} mode has separate colors.`
      : `Editing ${name} in ${side} mode. Your window stays in ${shown} mode.`
  return (
    <section className="looks-section" data-setting="own-colors" aria-label="Custom colors">
      <div className="looks-section-head">
        <h2>Custom colors</h2>
        <Segments
          label="Mode to edit"
          value={side}
          onChange={(to) => {
            setOpen(false)
            onSide(to)
          }}
          choices={[{ id: 'light', name: 'Light mode' }, { id: 'dark', name: 'Dark mode' }]}
        />
      </div>
      <p className="looks-quiet" role="status">{says}</p>
      <div className="looks-colors">
        <div className="looks-wells" ref={well}>
          <ToggleButtonGroup
            {...around}
            aria-label="Color to edit"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[at]}
            onSelectionChange={(keys) => {
              const now = wells.find(({ id }) => keys.has(id))?.id
              if (now) setAt(now)
            }}
          >
            {wells.map(({ id, name: called }) => (
              <ToggleButton
                key={id}
                id={id}
                data-well={id}
                className="looks-well"
                onPress={() => {
                  // It can be the one that is chosen already.
                  if (isSmall && !isOff) setOpen(true)
                }}
                {...(isOff && { 'aria-disabled': true, 'aria-describedby': describedBy, onFocus, onBlur })}
              >
                <span className="looks-swatch" style={{ background: colors[id] }} />
                <span className="looks-well-name">{called}</span>
                {bad.includes(id) && <StatusMark kind="stuck" size={16} name="Hard to read" />}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {why}
          <Button
            look="quiet"
            size="large"
            icon="undo"
            isDisabled={isPlain}
            off={off}
            onPress={() => {
              // It turns itself off. The color that is chosen is next to it, and stays.
              well.current?.querySelector<HTMLElement>(`[data-well=${at}]`)?.focus()
              onPlain(side)
            }}
          >
            Reset to theme
          </Button>
          {isSmall && <SmallPreview side={side}>{preview}</SmallPreview>}
        </div>
        {!isSmall && picker}
        {isSmall && (
          <Popup label="Pick a color" anchor={anchor} isOpen={isOpen} onOpenChange={setOpen} side="top start" width={286} returnTo={() => anchor.current as HTMLElement | null}>
            {picker}
          </Popup>
        )}
      </div>
      <Readable {...{ look, side, shown, onLook, notes, onNotes, off }} />
    </section>
  )
}

interface PickerProps {
  name: string
  value: string
  says: { isGood: boolean; says: string }
  /** Each step of a hand or a key, and what somebody typed: that is done at once. */
  onPick: (hex: string, isDone: boolean) => void
  off: string | undefined
}

const asColor = (hex: string) => parseColor(hex).toFormat('hsb')
const asHex = (color: Picked) => color.toString('hex').toLowerCase()

/** An area for strength and lightness, a slider for the color, and a field for its number. */
function Picker({ name, value, says, onPick, off }: PickerProps) {
  // It keeps the color with its hue: a gray has none, and black has no strength. The number alone
  // would throw both away in the middle of a move.
  const [color, setColor] = useState(() => asColor(value))
  if (asHex(color) !== value) setColor(asColor(value))
  const step = (to: Picked) => {
    setColor(to)
    onPick(asHex(to), false)
  }
  const { isOff, whileOff, why } = useOff(off)
  /** What was typed as a number and not sent yet. If the page goes while the field has the focus, nobody hears of it. */
  const typed = useRef('')
  useNotSaved(() => (typed.current.toLowerCase() === value ? null : { words: typed.current, why: off === undefined ? 'You left before pressing Enter.' : `${off}.` }),
    'Press Enter in the hex color field or clear it.')
  const done = (to: Picked) => {
    // What was typed when the server went away comes when the field is left. Then it waits, as a color that is moved.
    onPick(asHex(to), !isOff)
  }
  return (
    <div role="group" aria-label={`Pick a color for ${name}`} className="looks-picker" {...whileOff}>
      <ColorArea
        aria-label="Strength and lightness"
        colorSpace="hsb"
        xChannel="saturation"
        yChannel="brightness"
        className="looks-area"
        value={color}
        isDisabled={isOff}
        onChange={step}
      >
        <ColorThumb className="looks-thumb" />
      </ColorArea>
      <ColorSlider aria-label="Color" colorSpace="hsb" channel="hue" value={color} isDisabled={isOff} onChange={step}>
        <SliderTrack className="looks-hue">
          <ColorThumb className="looks-thumb" />
        </SliderTrack>
      </ColorSlider>
      <div
        className="looks-number"
        onInput={({ target }) => { if (target instanceof HTMLInputElement) typed.current = target.value }}
        // Both send it, or show the old one again. Only Enter does nothing while the server is away.
        onBlur={() => { typed.current = '' }}
        onKeyDownCapture={({ key }) => { if (key === 'Enter' && !isOff) typed.current = '' }}
      >
        <span className="looks-swatch" style={{ background: value }} />
        <ColorField
          aria-label="Hex color"
          value={color}
          isReadOnly={isOff}
          onChange={(to) => {
            // It comes with Enter, and when the field is left. An empty one changes nothing.
            if (to && asHex(to) !== value) done(to)
          }}
        >
          <Input />
        </ColorField>
      </div>
      <p className="looks-verdict" role="status">
        <StatusMark kind={says.isGood ? 'done' : 'stuck'} size={16} silent />
        {says.says}
      </p>
      {why}
    </div>
  )
}

interface ReadableProps {
  look: WholeLook
  side: Side
  /** The side that the window shows: the words here stand on that. */
  shown: Side
  onLook: (look: WholeLook) => void
  notes: Notes
  onNotes: (notes: Notes) => void
  off: string | undefined
}

/** Says whether everything can be read, and mends what can't. It never forbids a color. Its own words
    can be read whatever somebody picked: they stand in the colors of our first theme. */
function Readable({ look, side, shown, onLook, notes: { kept, mended }, onNotes, off }: ReadableProps) {
  const colors = colorsOf(look, side)
  const says = JSON.stringify([look.theme, side, colors])
  const { colors: bad, says: why } = troubled(colors)
  const box = useRef<HTMLDivElement>(null)
  /** A press took away the button that had the focus. */
  const wasPressed = useRef(false)
  const giveFocus = useEffectEvent(() => {
    if (!wasPressed.current) return
    wasPressed.current = false
    box.current?.focus()
  })
  useEffect(() => {
    giveFocus()
  })
  const theme = `${themes[0].id}-${shown}`
  const mend = () => {
    const { own, moved, surfaces } = fix(baseOf(look, side), ownOf(look, side))
    const next = withOwn(look, side, own)
    const after = colorsOf(next, side)
    wasPressed.current = true
    onNotes({ kept, mended: { after: JSON.stringify([next.theme, side, after]), words: fixedWords(colors, after, moved, surfaces), before: ownOf(look, side) } })
    onLook(next)
  }
  const count = bad.length === 1 ? '1 color has low contrast' : `${String(bad.length)} colors have low contrast`
  const marks = bad.filter((id) => id !== 'panel' && id !== 'side').slice(0, 4)
  const better = marks.length > 0 && kept !== says ? colorsOf(withOwn(look, side, fix(baseOf(look, side), ownOf(look, side)).own), side) : null
  return (
    <div ref={box} tabIndex={-1} className="looks-readable" data-theme={theme}>
      <div role="status">
        {bad.length === 0 && mended?.after !== says && (
          <p className="looks-fine">
            <StatusMark kind="done" size={18} silent />
            All colors have enough contrast against their backgrounds.
          </p>
        )}
        {bad.length === 0 && mended?.after === says && (
          <div className="looks-mended">
            <StatusMark kind="done" size={20} silent />
            <p><strong>All colors now have enough contrast.</strong> {mended.words}</p>
            <Button
              look="text"
              off={off}
              onPress={() => {
                wasPressed.current = true
                onNotes({ kept, mended: null })
                onLook(withOwn(look, side, mended.before))
              }}
            >
              Undo
            </Button>
          </div>
        )}
        {bad.length > 0 && kept === says && (
          <div className="looks-mended">
            <StatusMark kind="stuck" size={18} silent />
            <p>{count}.</p>
            <Button look="text" off={off} onPress={mend}>Improve contrast</Button>
          </div>
        )}
      </div>
      {bad.length > 0 && kept !== says && (
        <div className="looks-bad" role="alert">
          <div className="looks-bad-top">
            <StatusMark kind="stuck" size={20} silent />
            <p>
              <strong>{count}</strong>
              <br />
              {why}
            </p>
            <Button
              look="quiet"
              off={off}
              onPress={() => {
                wasPressed.current = true
                onNotes({ kept: says, mended })
              }}
            >
              Keep {bad.length === 1 ? 'it' : 'them'}
            </Button>
            <Button look="primary" icon="brush" off={off} onPress={mend}>Improve contrast</Button>
          </div>
          {better && (
            <ul className="looks-pairs" aria-label="Proposed color changes">
              {marks.map((id) => {
                const called = wells.find((one) => one.id === id)?.name
                return (
                  // How it looks now is hard to read, and that is what it shows.
                  <li key={id} style={{ background: better.side, color: better.ink }}>
                    <span aria-hidden="true" data-faint style={{ background: colors.side, color: colors[id] }}>{called}</span>
                    <Icon name="chevron" size={14} />
                    <span style={{ color: better[id] }}>{called}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
