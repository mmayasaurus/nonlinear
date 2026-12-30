import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, usePref, useStanding, useStore, useUnsaved } from '../../store/hooks.tsx'
import { asKept, isDraftKey, prefOf } from '../../store/ops.ts'
import { isMode, isRowHeight, lookPrefs, rowsPref, usualLook, usualRows, type Look } from '../../theme/look.ts'
import type { MacShows } from '../../wire/MacShows.ts'
import { LiveBackups } from '../backups/live.tsx'
import type { ScreenProps } from '../shell/screen.ts'
import { Preferences } from './general.tsx'
import type { Saving, Written } from './head.tsx'
import { PreferencesLook } from './look.tsx'
import { useOwnersName, type OwnersName } from './owners-name.ts'
import { TellMe, TellMeOff } from './tell-me.tsx'
import { tellings, type Telling } from './telling.ts'

// Preferences, with what the store has.

export function PreferencesScreen({ page }: ScreenProps) {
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

function Appearance() {
  const name = useOwnersName(false)
  const saving = useSaving(name)
  const off = useNotNow()
  const [theme, setTheme] = usePref<string>(lookPrefs.theme, usualLook.theme)
  const [mode, setMode] = usePref<Look['mode']>(lookPrefs.mode, usualLook.mode, isMode)
  const [font, setFont] = usePref<string>(lookPrefs.font, usualLook.font)
  const [rows, setRows] = usePref(rowsPref, usualRows, isRowHeight)
  return (
    <PreferencesLook
      saving={saving}
      // While it is being saved the head says that.
      written={name.isSaving ? undefined : writtenOf(name)}
      look={{ theme, mode, font }}
      onLook={(to) => {
        // Only what was picked: another window may have chosen the rest anew.
        if (to.theme !== theme) setTheme(to.theme)
        if (to.mode !== mode) setMode(to.mode)
        if (to.font !== font) setFont(to.font)
      }}
      rowHeight={rows}
      onRowHeight={setRows}
      off={off}
    />
  )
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
  const saving = useSaving(name, login.isSaving)
  const off = useNotNow()
  // Going to another page is leaving the field too.
  const { leave } = name
  useEffect(() => leave, [leave])
  const mac = useMac()
  const [notices, setNotice] = useNotices()
  const [asks, setAsks] = useState(false)
  /** The Mac said no, and somebody is shown how to turn it on after all. */
  const [helps, setHelps] = useState(false)
  // Once the Mac allows them there is nothing left to show.
  const isOver = helps && mac.says === 'allowed'
  if (isOver) setHelps(false)
  const said = useRef(mac.says)
  useEffect(() => {
    if (mac.says === 'allowed' && (said.current === 'off' || said.current === 'unasked')) toast({ text: 'Your Mac shows them now.' })
    said.current = mac.says
  }, [mac.says])
  return (
    <>
      <Preferences
        saving={saving}
        name={name.writing}
        nameRefused={name.refused}
        isNameSaving={name.isSaving}
        atLogin={login.on}
        onAtLogin={login.set}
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
      <TellMe
        isOpen={asks}
        happened={null}
        onClose={() => {
          setAsks(false)
        }}
        onAsk={() => {
          setAsks(false)
          mac.ask((says) => {
            if (says === 'off') setHelps(true)
          })
        }}
      />
      <TellMeOff
        isOpen={helps}
        onClose={() => {
          setHelps(false)
        }}
        onOpenSettings={mac.openSettings}
      />
    </>
  )
}

/** What the Mac says isn't in the store: no event of ours tells of it, and asking it again is
    never the same call twice. A no to a call is said at the edge. */
const failed = (text: string) => (why: unknown) => {
  toast({ text, note: why instanceof Error ? why.message : String(why), wrong: true })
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

/** What the Mac says about notices of Nonlinear, as it is now: the owner changes that outside
    of the window. The app tells every window of it, and whoever comes back to one looks again. */
function useMac() {
  const store = useStore()
  const isHere = useStanding().is === 'here'
  const [says, setSays] = useState<MacShows>()
  const isAsking = useRef(false)
  useEffect(() => {
    if (!isHere) return
    let turn = 0
    let again: ReturnType<typeof setTimeout> | undefined
    const stop = () => {
      turn += 1
      clearTimeout(again)
    }
    const look = () => {
      stop()
      const mine = turn
      // The Mac can time out while Nonlinear still answers. Keep the last answer meanwhile.
      const read = (left: number) => {
        store.call({ window: 'mac_shows' }).then(
          (said) => {
            if (turn === mine) setSays(said)
          },
          () => {
            if (turn === mine && left > 0) again = setTimeout(() => { read(left - 1) }, 1_000)
          },
        )
      }
      read(2)
    }
    const heard = (event: Event) => {
      const { detail } = event as CustomEvent<unknown>
      if (detail === 'allowed' || detail === 'unasked' || detail === 'off' || detail === 'unable') {
        stop()
        setSays(detail)
      }
    }
    look()
    const listening = new AbortController()
    window.addEventListener('nonlinear:notices', heard, listening)
    window.addEventListener('focus', look, listening)
    return () => {
      stop()
      listening.abort()
    }
  }, [store, isHere])
  return {
    says,
    ask: (then: (says: MacShows) => void) => {
      if (isAsking.current) return
      isAsking.current = true
      store
        .call({ window: 'ask_for_notices' })
        .then(
          (now) => {
            setSays(now)
            then(now)
          },
          failed('Your Mac didn’t ask.'),
        )
        .finally(() => {
          isAsking.current = false
        })
    },
    openSettings: () => {
      store.call({ window: 'open_notice_settings' }).catch(failed('The Mac’s settings weren’t opened.'))
    },
  }
}
