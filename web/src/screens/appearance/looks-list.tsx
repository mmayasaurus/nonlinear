import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { themes } from '../../theme/palettes.ts'
import type { OwnFont, SavedLook } from '../yours/made-of.ts'
import { Rename } from '../yours/rename.tsx'
import { noteOfLook, wearing } from './wear.ts'

interface LooksListProps {
  /** What the look that is on is called. */
  name: string
  saved: readonly SavedLook[]
  /** The one that is on. */
  on: number | null
  own: readonly OwnFont[]
  onChoose: (look: SavedLook) => void
  onName: (id: number, name: string, from: string) => void
  onTrash: (look: SavedLook) => void
  /** In a small window it stands in here. */
  save: ReactNode
  off?: string | undefined
}

/** The button with the name of the look that is on. It opens all that were saved. */
export function LooksList({ name, saved, on, own, onChoose, onName, onTrash, save, off }: LooksListProps) {
  const [renames, setRenames] = useState<number | null>(null)
  const list = useNextLine()
  const box = useRef<HTMLUListElement | null>(null)
  const lineOf = (id: number) => {
    const line = box.current?.querySelector<HTMLElement>(`[data-key="${String(id)}"]`)
    if (line && !line.hasAttribute('tabindex')) line.tabIndex = -1
    return line
  }
  return (
    <Popup
      label="Your saved looks"
      side="bottom end"
      width={392}
      onOpenChange={() => {
        setRenames(null)
      }}
      button={
        <Button data-setting="saved-looks" label={`${name}, your look`}>
          <Title lines={1}>{name}</Title>
          <span className="looks-caret"><Icon name="chevron" size={14} /></span>
        </Button>
      }
    >
      <div className="looks-saved">
        <h3>Your saved looks</h3>
        <ul ref={(at) => { box.current = at; list(at) }} aria-label="Your saved looks">
          {saved.map((one) => (
            <li key={one.id} data-key={one.id} data-renames={renames === one.id || undefined}>
              <Picture look={one} own={own} />
              {renames === one.id ? (
                <Rename
                  name={one.name}
                  taken={[...saved.filter(({ id }) => id !== one.id), ...themes].map((other) => other.name)}
                  what="A look"
                  off={off}
                  onName={(to, was) => {
                    onName(one.id, to, was)
                    setRenames(null)
                    lineOf(one.id)?.focus()
                  }}
                  onClose={() => {
                    setRenames(null)
                    lineOf(one.id)?.focus()
                  }}
                />
              ) : (
                <>
                  <MayBeOff
                    className="looks-saved-name"
                    aria-current={one.id === on || undefined}
                    off={off}
                    onPress={() => {
                      onChoose(one)
                    }}
                  >
                    <strong><Words>{one.name}</Words></strong>
                    <span className="looks-quiet looks-small">{noteOfLook(one.look, own)}</span>
                  </MayBeOff>
                  <span className="looks-tick">{one.id === on && <Icon name="check" color="acc" label="This one is on" />}</span>
                  <Menu
                    label={one.name}
                    width={214}
                    returnTo={() => lineOf(one.id)}
                    button={<IconButton icon="more" iconSize={18} size={32} label={`More about ${one.name}`} off={off} />}
                  >
                    <MenuItem icon="write" onAction={() => { setRenames(one.id) }}>Change its name</MenuItem>
                    <MenuItem
                      icon="trash"
                      onAction={() => {
                        // The next line gets the focus, or the one before, or the whole list if it was the only one.
                        const at = saved.findIndex(({ id }) => id === one.id)
                        const next = saved[at + 1] ?? saved[at - 1]
                        onTrash(one)
                        requestAnimationFrame(() => {
                          ;(next ? lineOf(next.id) : box.current?.closest<HTMLElement>('[role=dialog]'))?.focus()
                        })
                      }}
                    >
                      Put it in the trash
                    </MenuItem>
                  </Menu>
                </>
              )}
            </li>
          ))}
        </ul>
        {saved.length === 0 && <p className="looks-saved-none">You have saved none yet.</p>}
        <p className="looks-saved-foot">A look keeps your colors, fonts, icons and the height of a row together.</p>
        {save && <div className="looks-saved-save">{save}</div>}
      </div>
    </Popup>
  )
}

/** Both sides of a look, very small. */
function Picture({ look: { look }, own }: { look: SavedLook; own: readonly OwnFont[] }) {
  return (
    <span className="looks-picture" aria-hidden="true">
      {(['light', 'dark'] as const).map((side) => {
        const { theme, style } = wearing(look, side, false, own)
        return <span key={side} data-theme={theme} style={style}><i /></span>
      })}
    </span>
  )
}

interface SaveLookProps {
  /** What is typed as its name. The page keeps it: in a small window this goes with the list around it. */
  name: string
  onType: (change: (name: string) => string) => void
  taken: readonly string[]
  /** `then`: once the server has it, and not before. */
  onSave: (name: string, then: () => void) => void
  isSaving: boolean
  refused?: string | undefined
  /** Another name is written: what was refused is about the one before. */
  onChanged?: (() => void) | undefined
  /** It is closed. What is still on its way, or was refused, is the window's to tell of from now on. */
  onClosed?: (() => void) | undefined
  off?: string | undefined
}

/** "Save this look…" with the question what it is called. */
export function SaveLook({ name, onType, taken, onSave, isSaving, refused, onChanged, onClosed, off }: SaveLookProps) {
  const [isOpen, setOpen] = useState(false)
  const now = name.trim()
  const isTwice = taken.some((one) => one.trim().toLowerCase() === now.toLowerCase())
  const save = () => {
    // A key sends as little as the button does.
    if (now === '' || isTwice || isSaving || off !== undefined) return
    onSave(now, () => {
      onType((is) => (is.trim() === now ? '' : is))
      setOpen(false)
    })
  }
  return (
    <FieldAsk
      title="What is it called?"
      side="bottom end"
      width={300}
      isOpen={isOpen}
      onOpenChange={(to) => {
        setOpen(to)
        if (!to) onClosed?.()
      }}
      button={<Button icon="plus" off={off}>Save this look…</Button>}
      answers={(close) => (
        <>
          <Button look="primary" isDisabled={now === '' || isTwice} isPending={isSaving} onPress={save}>Save the look</Button>
          <Button look="quiet" onPress={close}>Cancel</Button>
        </>
      )}
    >
      <div
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          save()
        }}
      >
        <Field
          label="Name of the look"
          hideLabel
          look="medium"
          autoFocus
          value={name}
          onChange={(to) => {
            onType(() => to)
            onChanged?.()
          }}
          {...(isTwice && now !== '' && { error: 'Another look is called that already.' })}
        />
        <Refused what="Not saved." isKept>{refused}</Refused>
      </div>
    </FieldAsk>
  )
}
