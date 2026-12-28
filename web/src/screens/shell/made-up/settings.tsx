// Real stage 1 settings pages wired into the made-up Shell with sample data, so browser tests
// exercise `shell.tsx` directly (focus on a found setting, Esc while writing, ⌘-click, reload,
// and missing settings) without duplicating frame logic.
import { useState } from 'react'
import { accounts, hookPlaces, members, retired } from '../../../gallery/crew-samples.ts'
import type { Drafting } from '../../../parts/drafts.ts'
import { toast } from '../../../parts/toast.tsx'
import { usualLook, type Look } from '../../../theme/look.ts'
import type { Snapshot } from '../../../wire/Snapshot.ts'
import { Backups } from '../../backups/backups.tsx'
import { AccountsPage } from '../../crew/accounts-page.tsx'
import { CrewPage } from '../../crew/crew-page.tsx'
import { HooksPage } from '../../crew/hooks-page.tsx'
import type { CrewLinks } from '../../crew/types.ts'
import { Preferences } from '../../preferences/general.tsx'
import { PreferencesLook, type RowHeight } from '../../preferences/look.tsx'
import { tellings, type Telling } from '../../preferences/telling.ts'
import { useAddress } from '../router.tsx'
import type { ScreenProps } from '../screen.ts'

const initialSettingsMode = new URLSearchParams(window.location.search).get('settings')
const now = new Date().setHours(14, 30, 0, 0)
const snapshots: Snapshot[] = [
  { at: now - 20 * 60_000, dir: 'backups/1', bytes: 24_000_000 },
  { at: now - 80 * 60_000, dir: 'backups/2', bytes: 24_000_000 },
]
const crewLinks: CrewLinks = {
  issue: (id) => `/issue/${id}`,
  pull: ({ number }) => `https://example.com/pull/${String(number)}`,
  agent: (id) => `/crew/${String(id)}`,
  questions: ({ name }) => `/waiting?agent=${name}`,
  accounts: '/crew/accounts',
}
const nothing = () => undefined
const emptyDrafting: Drafting = {
  drafts: {},
  write: nothing,
  putAway: nothing,
  throwAway: nothing,
}
const agentWriting: Drafting = {
  ...emptyDrafting,
  drafts: { 'new name': { from: '', text: 'agent-x' } },
}
const accountWriting: Drafting = {
  ...emptyDrafting,
  drafts: { 'account name': { from: '', text: 'Claude 2' } },
}

function useSettingsMode(): string | null {
  const { choices } = useAddress()
  return new URLSearchParams(choices).get('settings') ?? initialSettingsMode
}

export function MadeUpPreferences({ page }: ScreenProps) {
  const mode = useSettingsMode()
  const [name, setName] = useState('Owner')
  const [draft, setDraft] = useState<string | null>(null)
  const [atLogin, setAtLogin] = useState(false)
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  const [look, setLook] = useState<Look>(usualLook)
  const [rowHeight, setRowHeight] = useState<RowHeight>('roomy')

  if (page === 'look') {
    return (
      <PreferencesLook
        saving="saved"
        written={undefined}
        look={look}
        onLook={setLook}
        rowHeight={rowHeight}
        onRowHeight={setRowHeight}
      />
    )
  }
  if (page === 'backups') {
    const isEmpty = mode === 'empty'
    return (
      <Backups
        snapshots={isEmpty ? [] : snapshots}
        bytes={isEmpty ? 0 : 48_000_000}
        failed={isEmpty ? 'The disk is full.' : null}
        second={isEmpty ? null : { kind: 'cloud', name: 'iCloud Drive', lastCopy: now - 20 * 60_000, state: 'works' }}
        leftover={null}
        isRunning={false}
        onBackUp={() => {
          toast({ text: 'Backup started.' })
        }}
        onShowInFinder={nothing}
        onChooseSecond={nothing}
        onTakeAway={nothing}
        onLookInside={nothing}
      />
    )
  }
  const save = () => {
    if (draft !== null && draft.trim() !== '') setName(draft.trim())
    setDraft(null)
  }
  return (
    <Preferences
      saving="saved"
      name={{
        value: draft ?? name,
        onChange: setDraft,
        saveTyped: save,
        saveShown: save,
        reset: () => {
          setDraft(null)
        },
        isWritten: draft !== null,
      }}
      atLogin={atLogin}
      onAtLogin={setAtLogin}
      non={{ path: '~/.local/bin/non', works: true }}
      onMoveNon={() => {
        toast({ text: 'Choose a place for non.' })
      }}
      tells={tells}
      onTell={(what, on) => {
        setTells(on ? [...tells, what] : tells.filter((one) => one !== what))
      }}
      mac="allowed"
      onMac={nothing}
    />
  )
}

export function MadeUpCrew({ page }: ScreenProps) {
  const mode = useSettingsMode()
  const isEmpty = mode === 'empty'
  if (page === 'accounts') {
    return (
      <AccountsPage
        accounts={isEmpty ? [] : accounts}
        crew={members.map(({ crew }) => crew)}
        writing={isEmpty ? accountWriting : emptyDrafting}
        askedAt={isEmpty ? null : now}
        onAdd={() => {
          toast({ text: 'Add an account.' })
        }}
        onSignIn={nothing}
        onNeverMind={nothing}
        onAskAgain={() => {
          toast({ text: 'Asked again.' })
        }}
      />
    )
  }
  if (page === 'hooks') {
    return (
      <HooksPage
        places={hookPlaces}
        onAdd={nothing}
        onTakeAway={nothing}
        onLookAgain={nothing}
      />
    )
  }
  return (
    <CrewPage
      members={members}
      retired={isEmpty ? [] : retired}
      accounts={accounts}
      links={crewLinks}
      writing={isEmpty ? agentWriting : emptyDrafting}
      onAdd={() => {
        toast({ text: 'Add an agent.' })
      }}
      onChange={nothing}
      onShowSignOn={nothing}
      onRetire={nothing}
      onBringBack={nothing}
    />
  )
}
