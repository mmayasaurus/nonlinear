import { useEffect, useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, usePref, useStanding, useStore, useUnsaved } from '../../store/hooks.tsx'
import { isDraftKey, prefOf } from '../../store/ops.ts'
import { isMode, isRowHeight, lookPrefs, rowsPref, usualLook, usualRows, type Look } from '../../theme/look.ts'
import type { MacShows } from '../../wire/MacShows.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { Preferences } from './general.tsx'
import type { PreferencesPages, Saving, Written } from './head.tsx'
import { PreferencesLook } from './look.tsx'
import { useOwnersName, type OwnersName } from './owners-name.ts'
import { TellMe, TellMeOff } from './tell-me.tsx'
import { tellings, type Telling } from './telling.ts'

// Preferences, with what the store has.

const at = (page?: string) => addressOf('/preferences/:page?', page === undefined ? {} : { page })
const pages: PreferencesPages = { general: at(), look: at('look') }

export function PreferencesScreen({ page }: ScreenProps) {
  return page === 'look' ? <Appearance /> : <General />
}

/** Whether all that was changed here has arrived. Nothing is said while something else in the
    window waits: "Everything is saved" wouldn't be true, and what waits says so by itself. */
function useSaving({ isSaving }: OwnersName): Saving | undefined {
  const unsaved = useUnsaved().filter(({ state }) => state !== 'said')
  const choices = unsaved.filter(({ op }) => {
    const pref = prefOf(op)
    return pref !== undefined && !isDraftKey(pref.key)
  })
  if (choices.some(({ needsYou }) => needsYou)) return 'failed'
  if (isSaving || choices.length > 0) return 'saving'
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
      pages={pages}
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

/** Which kinds the Mac tells the owner, under this name: `{ "stuck": false }`. Only what was
    chosen is in there. The server reads it before it hands the Mac a notice. */
const NOTICES = 'mac_notices'
type Chosen = Partial<Record<Telling, boolean>>
const isChosen = (value: JsonValue): value is Chosen => typeof value === 'object' && value !== null && !Array.isArray(value)

function General() {
  const name = useOwnersName(true)
  const saving = useSaving(name)
  const off = useNotNow()
  const login = useAtLogin()
  const mac = useMac()
  const [chosen, setChosen] = usePref<Chosen>(NOTICES, {}, isChosen)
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
        pages={pages}
        saving={saving}
        name={name.writing}
        nameRefused={name.refused}
        isNameSaving={name.isSaving}
        atLogin={login.on}
        onAtLogin={login.set}
        tells={tellings.filter(({ id, usual }) => chosen[id] ?? usual).map(({ id }) => id)}
        onTell={(what, on) => {
          setChosen({ ...chosen, [what]: on })
        }}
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

/** Whether Nonlinear starts when the owner logs in. `null` until the Mac has said it. */
function useAtLogin(): { on: boolean | null; set: (on: boolean) => void } {
  const store = useStore()
  const isHere = useStanding().is === 'here'
  const [on, setOn] = useState<boolean | null>(null)
  const isAsking = useRef(false)
  useEffect(() => {
    if (!isHere) return
    store.call({ window: { at_login: { on: null } } }).then(setOn, () => {
      // Then the switch goes on saying that the Mac hasn't said it.
    })
  }, [store, isHere])
  const set = (to: boolean) => {
    if (isAsking.current) return
    isAsking.current = true
    store
      .call({ window: { at_login: { on: to } } })
      .then(setOn, failed('That wasn’t changed.'))
      .finally(() => {
        isAsking.current = false
      })
  }
  return { on, set }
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
    const look = () => {
      store.call({ window: 'mac_shows' }).then(setSays, () => {
        // What it said last stays until it answers again.
      })
    }
    const heard = (event: Event) => {
      const { detail } = event as CustomEvent<unknown>
      if (detail === 'allowed' || detail === 'unasked' || detail === 'off' || detail === 'unable') setSays(detail)
    }
    look()
    const listening = new AbortController()
    window.addEventListener('nonlinear:notices', heard, listening)
    window.addEventListener('focus', look, listening)
    return () => {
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
