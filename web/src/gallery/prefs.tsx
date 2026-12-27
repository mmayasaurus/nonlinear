import { useState, type ReactElement, type ReactNode } from 'react'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Preferences, type MacNotices } from '../screens/preferences/general.tsx'
import type { PreferencesPages } from '../screens/preferences/head.tsx'
import { PreferencesLook, type RowHeight } from '../screens/preferences/look.tsx'
import { TellMe, TellMeOff } from '../screens/preferences/tell-me.tsx'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import './prefs.css'

// Preferences, backups, history, trash and the first start, with made-up things in them.
// `gallery.html?only=prefs` lists them, and `&show=Backups` shows one, as large as the window.

const asked = new URLSearchParams(window.location.search)
const pages: PreferencesPages = {
  general: '#general',
  look: '#look',
  backups: '#backups',
}
const off = asked.has('off') ? 'Not while Nonlinear doesn’t answer' : undefined
const say = (text: string) => () => {
  toast({ text })
}

const MINUTE = 60_000

/** Two thirty in the afternoon of today, so that nothing here changes with the hour. */
const now = new Date().setHours(14, 30, 0, 0)

const minusMinutes = (minutes: number) => now - minutes * MINUTE

const screens: Record<string, () => ReactElement> = {
  Preferences: () => <General mac="allowed" />,
  PreferencesOff: () => <General mac="off" />,
  PreferencesUnasked: () => <General mac="unasked" />,
  PreferencesLook: () => <Looks />,
  TellMe: () => (
    <Over>
      {(isOpen, close) => (
        <TellMe
          isOpen={isOpen}
          happened={{ what: 'stuck', by: 'agent-b', at: minusMinutes(8) }}
          onClose={close}
          onAsk={say('The Mac would ask now.')}
        />
      )}
    </Over>
  ),
  TellMeOff: () => (
    <Over>
      {(isOpen, close) => (
        <TellMeOff isOpen={isOpen} onClose={close} onOpenSettings={say('The Mac’s settings would open.')} />
      )}
    </Over>
  ),
}

export function PrefsScreens() {
  const mode = asked.get('mode')
  const [look] = useState<Look>({
    ...usualLook,
    theme: asked.get('theme') ?? usualLook.theme,
    mode: mode === 'light' || mode === 'dark' ? mode : 'mac',
  })
  useLook(look)
  const Shown = screens[asked.get('show') ?? '']
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      {Shown ? (
        <Shown />
      ) : (
        <main className="gallery" tabIndex={-1}>
          <h1>Gallery</h1>
          <ul>
            {Object.keys(screens).map((name) => (
              <li key={name}>
                <TextLink href={`/gallery.html?only=prefs&show=${name}`}>{name}</TextLink>
              </li>
            ))}
          </ul>
        </main>
      )}
      <Toasts />
    </LinksProvider>
  )
}

/** The window around a page of it. What stands at the left is another screen's work. */
function Around({ children }: { children?: ReactNode }) {
  return (
    <div className="around">
      <div className="around-side" />
      <main tabIndex={-1}>{children}</main>
    </div>
  )
}

/** Something that opens over the page. */
function Over({ page, children }: { page?: ReactNode; children: (isOpen: boolean, close: () => void) => ReactNode }) {
  const [isOpen, setIsOpen] = useState(true)
  return (
    <>
      <Around>{page}</Around>
      {children(isOpen, () => {
        setIsOpen(false)
      })}
    </>
  )
}

function General({ mac }: { mac: MacNotices }) {
  const [name, setName] = useState('Sam')
  const [atLogin, setAtLogin] = useState(false)
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  return (
    <Around>
      <Preferences
        pages={pages}
        saving="saved"
        name={name}
        onName={setName}
        atLogin={atLogin}
        onAtLogin={setAtLogin}
        non={{ path: '~/.local/bin/non', works: true }}
        onMoveNon={say('The Mac would ask for a folder.')}
        tells={tells}
        onTell={(what, on) => {
          setTells(on ? [...tells, what] : tells.filter((one) => one !== what))
        }}
        mac={mac}
        onMac={say('This would go to the Mac.')}
        off={off}
      />
    </Around>
  )
}

function Looks() {
  const [look, setLook] = useState(usualLook)
  const [height, setHeight] = useState<RowHeight>('roomy')
  return (
    <Around>
      <PreferencesLook
        pages={pages}
        saving="saved"
        look={look}
        onLook={setLook}
        rowHeight={height}
        onRowHeight={setHeight}
        off={off}
      />
    </Around>
  )
}
