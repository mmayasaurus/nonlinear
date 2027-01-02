import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { isSendWith, SEND_WITH_PREF, type SendWith } from '../../keys.ts'
import { useNotNow, usePref, useStanding, useStore, useUnsaved } from '../../store/hooks.tsx'
import { asKept, isDraftKey, prefOf } from '../../store/ops.ts'
import type { Op } from '../../wire/Op.ts'
import { WordCount } from './docs.tsx'
import { LiveAppearance } from '../appearance/live.tsx'
import { LeftForLater } from '../welcome/left.tsx'
import { LivePracticeSetting } from '../practice/live.tsx'
import { LiveShortcut } from '../quick/shortcut.tsx'
import { Finding } from './finding.tsx'
import { Preferences } from './general.tsx'
import { Notifications } from './notifications.tsx'
import type { Saving, Written } from './head.tsx'
import { AskTheMac, failed, useMac } from './mac-notices.tsx'
import { useNonLink } from './non-link.ts'
import { useOwnersName, type OwnersName } from './owners-name.ts'
import { tellings, type Telling } from './telling.ts'

// The pages of Settings that are about the app, with what the store has. ../settings/live.tsx
// says which page shows which.

/** What is chosen on "Permissions" and "Chats and memory" has operations of its own. */
const isChoice = (op: Op) => typeof op === 'object' && 'window' in op && typeof op.window === 'object' &&
  ('set_chat_context' in op.window || 'answer_name_folder' in op.window || 'ask_about_folders' in op.window)

/** Whether all that was changed here has arrived. Nothing is said while something in the window
    waits, because Nonlinear doesn't answer, or because it is of another page: "Everything is
    saved" wouldn't be true, and neither would "Saving…". What waits is said by the window.
    `isAsking`: the Mac is asked to change something, which the store doesn't know. */
function useSaving({ isSaving, isWaiting }: OwnersName, isAsking = false): Saving | undefined {
  const unsaved = useUnsaved().filter(({ state }) => state !== 'said')
  const choices = unsaved.filter(({ op }) => {
    const pref = prefOf(op)
    return (pref !== undefined && !isDraftKey(pref.key)) || isChoice(op)
  })
  if (choices.some(({ needsYou }) => needsYou)) return 'failed'
  if (choices.some(({ state }) => state !== 'saving') || (isWaiting && !isSaving)) return undefined
  if (isSaving || isAsking || choices.length > 0) return 'saving'
  return unsaved.length > 0 ? undefined : 'saved'
}

const writtenOf = ({ writing, refused }: OwnersName): Written | undefined =>
  writing.isWritten ? { what: 'Your name', wasRefused: refused?.name === writing.value.trim() } : undefined

/** For the head of a page that only shows choices. */
export function useWhatIsSaved(): { saving: Saving | undefined; written: Written | undefined } {
  const name = useOwnersName(false)
  return { saving: useSaving(name), written: name.isSaving ? undefined : writtenOf(name) }
}

export function LiveFinding() {
  const name = useOwnersName(false)
  return <Finding saving={useSaving(name)} written={name.isSaving ? undefined : writtenOf(name)} />
}

export function AppearancePage() {
  const name = useOwnersName(false)
  const saving = useSaving(name)
  // While it is being saved the head says that.
  return <LiveAppearance saving={saving} written={name.isSaving ? undefined : writtenOf(name)} />
}

/** Whether the Mac tells the owner of this kind: `mac_notices.stuck`, and `true` or `false`. Each
    kind has a choice of its own, so two windows never take back what the other one chose. Only
    what was chosen is there. The server reads it before it hands the Mac a notice. */
const noticeOf = (kind: Telling) => `mac_notices.${kind}`

function useNotices(): [readonly Telling[], (kind: Telling, on: boolean) => void] {
  const store = useStore()
  const wanted = useSyncExternalStore(store.subscribe, () =>
    tellings.filter(({ id, usual }) => asKept<boolean>(store.pref(noticeOf(id)), usual)).map(({ id }) => id).join(' '),
  )
  return [
    tellings.map(({ id }) => id).filter((id) => wanted.split(' ').includes(id)),
    (kind, on) => {
      store.setPref(noticeOf(kind), on)
    },
  ]
}

export function General() {
  const name = useOwnersName(true)
  const login = useAtLogin()
  const link = useNonLink()
  const saving = useSaving(name, login.isSaving || link.isLinking)
  const off = useNotNow()
  // Going to another page is leaving the field too.
  const { leave } = name
  useEffect(() => leave, [leave])
  const [sendWith, setSendWith] = usePref<SendWith>(SEND_WITH_PREF, 'usual', isSendWith)
  return (
    <Preferences
      setup={<LeftForLater />}
      practice={<LivePracticeSetting />}
      saving={saving}
      name={name.writing}
      nameRefused={name.refused}
      isNameSaving={name.isSaving}
      quick={<LiveShortcut />}
      atLogin={login.on}
      onAtLogin={login.set}
      sendWith={sendWith}
      onSendWith={setSendWith}
      non={link.non}
      nonFailure={link.failure}
      isLinking={link.isLinking}
      isNonUnchecked={link.unchecked !== null}
      onLinkNon={link.make}
      wordCount={<WordCount off={off} />}
      off={off}
    />
  )
}

/** What the Mac tells the owner, and whether it may. */
export function NotificationsPage() {
  const name = useOwnersName(false)
  const saving = useSaving(name)
  const off = useNotNow()
  const mac = useMac()
  const [notices, setNotice] = useNotices()
  const [asks, setAsks] = useState(false)
  return (
    <>
      <Notifications
        saving={saving}
        written={name.isSaving ? undefined : writtenOf(name)}
        mac={mac.says}
        onMac={() => {
          if (mac.says === 'unasked') setAsks(true)
          else mac.openSettings()
        }}
        tells={notices}
        onTell={setNotice}
        off={off}
      />
      <AskTheMac mac={mac} happened={null} isOpen={asks} onClose={() => { setAsks(false) }} />
    </>
  )
}

/** Whether Nonlinear starts when the owner logs in. `on` is `null` until the Mac has said it. It
    can be changed in the Mac's settings too, so whoever comes back to the window looks again. */
function useAtLogin(): { on: boolean | null; isSaving: boolean; set: (on: boolean) => void } {
  const store = useStore()
  const isHere = useStanding().is === 'here'
  const [on, setOn] = useState<boolean | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const isAsking = useRef(false)
  /** Counts the changes. An answer from before the last one says nothing any more. */
  const turn = useRef(0)
  const look = useCallback(() => {
    const mine = turn.current
    store.call({ window: { at_login: { on: null } } }).then(
      (said) => {
        if (turn.current === mine) setOn(said)
      },
      () => {
        // Then the switch goes on saying what it said, or that the Mac hasn't said it.
      },
    )
  }, [store])
  useEffect(() => {
    if (!isHere) return
    look()
    window.addEventListener('focus', look)
    return () => {
      window.removeEventListener('focus', look)
    }
  }, [look, isHere])
  const set = (to: boolean) => {
    if (isAsking.current) return
    isAsking.current = true
    turn.current += 1
    setIsSaving(true)
    const isOver = () => {
      isAsking.current = false
      turn.current += 1
      setIsSaving(false)
    }
    store.call({ window: { at_login: { on: to } } }).then(
      (said) => {
        isOver()
        setOn(said)
      },
      (why: unknown) => {
        isOver()
        failed('That wasn’t changed.')(why)
        // It may have been done all the same: the answer can get lost.
        look()
      },
    )
  }
  return { on, isSaving, set }
}
