import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { isSendWith, SEND_WITH_PREF, type SendWith } from '../../keys.ts'
import { useNotNow, usePref, useStanding, useStore, useUnsaved } from '../../store/hooks.tsx'
import { asKept, isDraftKey, prefOf } from '../../store/ops.ts'
import { Permissions } from './permissions.tsx'
import { DocsPreferences } from './docs.tsx'
import { LiveAppearance } from '../appearance/live.tsx'
import { LongChat } from '../chats/context.tsx'
import { AroundSettings } from '../chats/around-settings.tsx'
import { ChatPreferences } from './chat-preferences.tsx'
import { LiveBackups } from '../backups/live.tsx'
import { LeftForLater } from '../welcome/left.tsx'
import { LivePractice, LivePracticeSetting } from '../practice/live.tsx'
import { LiveShortcut } from '../quick/shortcut.tsx'
import type { ScreenProps } from '../shell/screen.ts'
import { Finding } from './finding.tsx'
import { Preferences } from './general.tsx'
import type { Saving, Written } from './head.tsx'
import { AskTheMac, failed, useMac } from './mac-notices.tsx'
import { useNonLink } from './non-link.ts'
import { useOwnersName, type OwnersName } from './owners-name.ts'
import { tellings, type Telling } from './telling.ts'

// Preferences, with what the store has.

export function PreferencesScreen({ page }: ScreenProps) {
  if (page === 'permissions') return <Permissions />
  if (page === 'chats') return <ChatPreferences><LongChat /><AroundSettings /></ChatPreferences>
  if (page === 'finding') return <LiveFinding />
  if (page === 'docs') return <Docs />
  if (page === 'practice') return <LivePractice />
  return page === 'look' ? <Appearance /> : page === 'backups' ? <LiveBackups /> : <General />
}

/** Whether all that was changed here has arrived. Nothing is said while something in the window
    waits, because Nonlinear doesn't answer, or because it is of another page: "Everything is
    saved" wouldn't be true, and neither would "Saving…". What waits is said by the window.
    `isAsking`: the Mac is asked to change something, which the store doesn't know. */
function useSaving({ isSaving, isWaiting }: OwnersName, isAsking = false): Saving | undefined {
  const unsaved = useUnsaved().filter(({ state }) => state !== 'said')
  const choices = unsaved.filter(({ op }) => {
    const pref = prefOf(op)
    return pref !== undefined && !isDraftKey(pref.key)
  })
  if (choices.some(({ needsYou }) => needsYou)) return 'failed'
  if (choices.some(({ state }) => state !== 'saving') || (isWaiting && !isSaving)) return undefined
  if (isSaving || isAsking || choices.length > 0) return 'saving'
  return unsaved.length > 0 ? undefined : 'saved'
}

const writtenOf = ({ writing, refused }: OwnersName): Written | undefined =>
  writing.isWritten ? { what: 'Your name', wasRefused: refused?.name === writing.value.trim() } : undefined

export function LiveFinding() {
  const name = useOwnersName(false)
  return <Finding saving={useSaving(name)} written={name.isSaving ? undefined : writtenOf(name)} />
}

function Appearance() {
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

function General() {
  const name = useOwnersName(true)
  const login = useAtLogin()
  const link = useNonLink()
  const saving = useSaving(name, login.isSaving || link.isLinking)
  const off = useNotNow()
  // Going to another page is leaving the field too.
  const { leave } = name
  useEffect(() => leave, [leave])
  const mac = useMac()
  const [notices, setNotice] = useNotices()
  const [sendWith, setSendWith] = usePref<SendWith>(SEND_WITH_PREF, 'usual', isSendWith)
  const [asks, setAsks] = useState(false)
  return (
    <>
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
        onLinkNon={link.make}
        tells={notices}
        onTell={setNotice}
        // Nothing stands there until the Mac has said how it is, and nothing in a copy that can
        // have no notices: no setting of the Mac's would change that.
        mac={mac.says === 'unasked' || mac.says === 'off' ? mac.says : 'allowed'}
        onMac={() => {
          if (mac.says === 'unasked') setAsks(true)
          else mac.openSettings()
        }}
        off={off}
      />
      <AskTheMac
        mac={mac}
        happened={null}
        isOpen={asks}
        onClose={() => {
          setAsks(false)
        }}
      />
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

function Docs() {
  const name = useOwnersName(false)
  const saving = useSaving(name)
  const off = useNotNow()
  return <DocsPreferences saving={saving} written={name.isSaving ? undefined : writtenOf(name)} off={off} />
}
