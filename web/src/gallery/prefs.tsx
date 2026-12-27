import { useState, type ReactElement, type ReactNode } from 'react'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Backups, type BackupsProps } from '../screens/backups/backups.tsx'
import { CopyBar } from '../screens/backups/copy-bar.tsx'
import { GoBack, type GoBackProps } from '../screens/backups/go-back.tsx'
import { Preferences, type MacNotices } from '../screens/preferences/general.tsx'
import type { PreferencesPages } from '../screens/preferences/head.tsx'
import { PreferencesLook, type RowHeight } from '../screens/preferences/look.tsx'
import { TellMe, TellMeOff } from '../screens/preferences/tell-me.tsx'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import type { CopyKind } from '../wire/CopyKind.ts'
import type { Snapshot } from '../wire/Snapshot.ts'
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

/** Half past two in the afternoon of today, so that nothing here changes with the hour. */
const now = new Date().setHours(14, 30, 0, 0)

const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const minusMinutes = (minutes: number) => now - minutes * MINUTE

/** One for each of the last 48 hours, of 28 days before that, and of two months. */
const snapshots: Snapshot[] = [
  ...Array.from({ length: 48 }, (_, i) => now - 20 * MINUTE - i * HOUR),
  ...Array.from({ length: 28 }, (_, i) => now - (i + 3) * DAY),
  now - 40 * DAY,
  now - 65 * DAY,
].map((at) => ({ at, dir: `backups/${String(at)}`, bytes: 24_000_000 }))
/** The one that is looked into. */
const looked = now - 80 * MINUTE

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
  Backups: () => <Kept />,
  BackupsTrouble: () => (
    <Kept
      snapshots={snapshots.slice(1)}
      failed="Free up some space on the disk, and check that you’re allowed to change the folder “backups” in Nonlinear’s data folder and what is in it."
      second={{ kind: 'disk', name: 'Old photos', lastCopy: now - 2 * DAY, state: 'away' }}
    />
  ),
  BackupsSame: () => (
    <Kept
      second={{ kind: 'folder', name: 'Copies', lastCopy: minusMinutes(20), state: 'same_disk' }}
      leftover={{ bytes: 1_900_000_000, at: now - 6 * DAY }}
    />
  ),
  BackupsNone: () => <Kept snapshots={[]} bytes={0} second={null} />,
  LookInside: () => <Copy copy={{ backup: { of: looked } }} />,
  GoBack: () => <Back since={{ issues: 2, comments: 9, others: 31 }} />,
  GoBackCounting: () => <Back since={null} />,
  GoBackFailed: () => (
    <Back
      since={{ issues: 0, comments: 0, others: 0 }}
      state={{ failed: 'There is no room on the disk for another backup. Free up some space, then try again.' }}
    />
  ),
  BarTest: () => <Copy copy="test" />,
  BarPractice: () => <Copy copy={{ practice: { since: now - 5 * HOUR } }} />,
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
      <main tabIndex={-1}>{children ?? <h1 className="around-title">All issues</h1>}</main>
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

function Kept(props: Partial<BackupsProps>) {
  const [opening, setOpening] = useState<Snapshot | null>(null)
  return (
    <Around>
      <Backups
        pages={pages}
        snapshots={snapshots}
        bytes={2_100_000_000}
        failed={null}
        second={{ kind: 'cloud', name: 'iCloud Drive', lastCopy: minusMinutes(20), state: 'works' }}
        leftover={null}
        isRunning={false}
        onBackUp={say('It would make a backup now.')}
        onShowInFinder={say('The Finder would open.')}
        onChooseSecond={say('The Mac would ask for a folder.')}
        onTakeAway={say('What is left over would go.')}
        onLookInside={setOpening}
        opening={opening}
        off={off}
        {...props}
      />
    </Around>
  )
}

/** The window of a copy: its bar over everything. */
function Copy({ copy }: { copy: CopyKind }) {
  return (
    <div className="around-copy">
      <CopyBar copy={copy} onGoBack={say('It would ask first.')} onClose={say('This window would close.')} off={off} />
      <Around />
    </div>
  )
}

function Back(props: Pick<GoBackProps, 'since'> & Partial<GoBackProps>) {
  const [isOpen, setIsOpen] = useState(true)
  return (
    <>
      <Copy copy={{ backup: { of: looked } }} />
      <GoBack
        isOpen={isOpen}
        to={looked}
        keptAs="Nonlinear before December 26"
        working={7}
        state="asks"
        onClose={() => {
          setIsOpen(false)
        }}
        onGoBack={say('It would go back now.')}
        off={off}
        {...props}
      />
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
