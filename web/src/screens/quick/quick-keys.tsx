import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Setting } from '../settings/section.tsx'
import { About } from '../said/about.tsx'
import { answerTo, heldKeys, readKeys, saidKeys, sameKeys, type KeysAnswer, type PressedKeys } from './may-be-keys.ts'
import './quick.css'

/** So long the keys have to arrive, in milliseconds. */
const WAITS = 15_000

/** What the Mac says to the keys that it was asked for. `waiting`: it gave them, and they have to be
    pressed once. `works`: they arrived. `taken`: it didn't give them. */
export type Tried = 'waiting' | 'works' | 'taken'

interface QuickShortcutProps {
  /** The caps of the keys that work now. `null`: none. */
  keys: readonly string[] | null
  onChange: () => void
  onNone: () => void
  off?: string | undefined
}

/** The row in Settings, General. */
export function QuickShortcut({ keys, onChange, onNone, off }: QuickShortcutProps) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <Setting id="quick-add-shortcut" name="Quick Add shortcut" hint="Open a small window over any app to create an issue.">
      <div ref={box} className="quick-shortcut">
        {keys ? <Keys press={keys} /> : <span className="quick-none">None</span>}
        <Button onPress={onChange} off={off}>Change…</Button>
        {keys && (
          <Button
            look="quiet"
            off={off}
            onPress={() => {
              // This button goes, and the one beside it stays.
              box.current?.querySelector('button')?.focus()
              onNone()
            }}
          >
            Turn off
          </Button>
        )}
      </div>
    </Setting>
  )
}

export interface QuickKeysProps {
  isOpen: boolean
  /** What the Mac said last, and to which keys. `null` until it has said something. A new `Tried` for
      each time it was asked. */
  tried: { keys: PressedKeys; says: Tried } | null
  /** Asks the Mac for them. Until they have arrived once, the ones before stay kept somewhere. */
  onTry: (keys: PressedKeys) => void
  onReset?: (() => void) | undefined
  /** They work, and this closes. */
  onDone: () => void
  /** All stays as it was before this opened. */
  onCancel: () => void
  /** No keys open the small window. */
  onOff: () => void
}

/** Choosing the keys for the small window. They count only after they have arrived once: the Mac
    also says yes to keys that another app takes first. */
export function QuickKeys(props: QuickKeysProps) {
  const { isOpen, tried: last } = props
  const { onTry, onDone, onCancel, onOff } = props
  const [here, setHere] = useState<Here | null>(null)
  // The next time it begins anew, whoever closed it.
  if (!isOpen && here) setHere(null)
  // What the Mac said to the keys before these isn't an answer to these, nor what it said to the same
  // keys the last time.
  const tried = here?.answer === 'fine' && last && last !== here.before && sameKeys(last.keys, here.keys) ? last : null
  return (
    <Dialog
      label="Quick Add shortcut"
      width={520}
      isOpen={isOpen}
      onClose={tried?.says === 'works' ? onDone : onCancel}
      close={null}
    >
      <Choosing here={here} onHere={setHere} last={last} tried={tried} onReset={props.onReset} onTry={onTry} onDone={onDone} onCancel={onCancel} onOff={onOff} />
    </Dialog>
  )
}

/** What was pressed here last, and what we said to it. */
interface Here {
  keys: PressedKeys
  answer: KeysAnswer
  /** What the Mac had said last when they were pressed. */
  before?: QuickKeysProps['tried']
}

/** What the box shows: the keys that were pressed, and what is to say about them. */
type Shown = 'choose' | 'waiting' | 'late' | 'works' | Exclude<KeysAnswer, 'fine'>

const says: Record<Exclude<Shown, 'missing'>, { head: string; text: string }> = {
  choose: { head: 'Press your shortcut', text: 'Press the keys together, including ⌘ or ⌃.' },
  waiting: { head: 'Test the shortcut', text: 'Press the same keys again so Nonlinear can detect the shortcut.' },
  works: { head: 'It works', text: 'Use this shortcut to open Quick Add over any app.' },
  late: { head: 'Shortcut not detected', text: 'Nonlinear didn’t detect the shortcut within 15 seconds. Another app may be using it.' },
  taken: { head: 'Shortcut in use', text: 'Your Mac or another app already uses this shortcut.' },
  voiceover: { head: 'VoiceOver uses these keys', text: 'You can still use this shortcut if you never use VoiceOver.' },
  sound: { head: 'Media keys aren’t supported', text: 'Listening for this shortcut requires extensive permissions on your Mac. Nonlinear never requests them.' },
}
const saysOf = (shown: Shown, keys: PressedKeys | null) =>
  shown === 'missing'
    ? { head: 'Include ⌘ or ⌃', text: `Hold Command or Control with another key.${keys?.isLetter ? ' Otherwise, you couldn’t type this letter.' : ''}` }
    : says[shown]

const marks: Record<Shown, ReactNode> = {
  choose: null,
  waiting: null,
  works: <StatusMark kind="done" size={20} silent />,
  late: <Icon name="away" size={20} color="prog" />,
  voiceover: <Icon name="away" size={20} color="prog" />,
  taken: <Icon name="blocked" size={20} color="mut" />,
  missing: <Icon name="blocked" size={20} color="mut" />,
  sound: <Icon name="blocked" size={20} color="mut" />,
}

interface ChoosingProps extends Omit<QuickKeysProps, 'isOpen'> {
  here: Here | null
  onHere: (here: Here | null) => void
  /** What the Mac said last, to whichever keys. */
  last: QuickKeysProps['tried']
}

function Choosing({ here, onHere: setHere, last, tried, onReset, onTry, onDone, onCancel, onOff }: ChoosingProps) {
  const [held, setHeld] = useState<readonly string[]>([])
  /** What is waited for: first for the Mac's answer, then for the keys. Each has its own 15 seconds. */
  const waits = here?.answer === 'fine' && (tried === null || tried.says === 'waiting') ? (tried ?? here) : null
  /** The one whose 15 seconds are over. */
  const [late, setLate] = useState<typeof waits>(null)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    box.current?.focus()
  }, [])
  useEffect(() => {
    if (!waits) return
    const timer = setTimeout(() => { setLate(waits) }, WAITS)
    return () => { clearTimeout(timer) }
  }, [waits])

  const shown: Shown = !here
    ? 'choose'
    : here.answer !== 'fine'
      ? here.answer
      : waits !== null && late === waits
        ? 'late'
        : (tried?.says ?? 'waiting')
  const keys = here?.keys ?? null
  // While they are tried, they mean what they will mean.
  const listens = shown !== 'waiting' && shown !== 'works'
  const ask = (now: PressedKeys) => {
    setHere({ keys: now, answer: 'fine', before: last })
    // They are pressed there. And the button that asked goes: a second Enter would be for another one.
    box.current?.focus()
    onTry(now)
  }
  const again = () => {
    onReset?.()
    setHere(null)
    setHeld([])
    box.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const { key, metaKey, ctrlKey, altKey } = event
    // The "i" in here has keys of its own.
    if (event.target !== event.currentTarget) return
    // Tab goes on to the buttons, and Esc closes this. With ⌘ or ⌃ they could be meant.
    if ((key === 'Tab' || key === 'Escape') && !metaKey && !ctrlKey && !altKey) return
    event.preventDefault()
    event.stopPropagation()
    if (!listens || event.repeat) return
    const now = readKeys(event)
    if (!now) {
      setHere(null)
      setHeld(heldKeys(event))
      return
    }
    setHeld([])
    const answer = answerTo(now)
    if (answer === 'fine') ask(now)
    else setHere({ keys: now, answer })
  }
  const caps = keys?.caps ?? held
  const { head, text } = saysOf(shown, keys)
  return (
    <div className="quick-keys">
      <div className="quick-keys-body">
        <h2>Quick Add shortcut</h2>
        <p className="quick-keys-sub">Open a small window over any app to create an issue.</p>
        <div
          ref={box}
          className="quick-keys-box"
          role="group"
          aria-label="Shortcut keys"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onKeyUp={(event) => { if (listens) setHeld(heldKeys(event)) }}
          onBlur={() => { setHeld([]) }}
        >
          <span className="quick-caps" {...(caps.length > 0 && { role: 'img', 'aria-label': saidKeys(caps) })}>
            {caps.map((cap) => <kbd key={cap}>{cap}</kbd>)}
          </span>
          <div role="status">
            <div className="quick-keys-head">
              {marks[shown]}
              {head}
              {shown === 'voiceover' && (
                <About what="What is VoiceOver?">
                  VoiceOver is your Mac’s screen reader for people who have trouble seeing the screen. Turn it on in System Settings.
                </About>
              )}
            </div>
            <p>{text}</p>
          </div>
        </div>
      </div>
      <footer className="quick-keys-foot">
        {shown === 'works' ? (
          <Button look="primary" onPress={onDone}>Done</Button>
        ) : (
          <>
            {shown !== 'choose' && <Button onPress={again}>Choose another shortcut…</Button>}
            <span className="quick-keys-gap" />
            <Button onPress={onCancel}>Cancel</Button>
            {shown === 'late' && keys && <Button onPress={() => { ask(keys) }}>Try again</Button>}
            {shown === 'voiceover' && keys ? <Button key="use" onPress={() => { ask(keys) }}>Use anyway</Button> : <Button key="off" onPress={onOff}>Turn off shortcut</Button>}
          </>
        )}
      </footer>
    </div>
  )
}
