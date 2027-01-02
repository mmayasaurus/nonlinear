import { useEffect } from 'react'
import { Button } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { useAnswer, useBasics, useNotNow, useStore } from '../../store/hooks.tsx'
import { BACKUPS } from '../backups/second-folder.ts'
import { stateOf } from '../crew/account-state.tsx'
import { ACCOUNTS, byCrew, useAskedOnReturn } from '../crew/live-asks.ts'
import { programs } from '../crew/words.ts'
import { BY_KEYS, COMPANY_KEYS_OP } from '../keys/live-keys.tsx'
import { Setting } from '../settings/section.tsx'
import { SETTINGS } from '../settings/table.ts'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { laterOf, useHowFar, useLeft, type Left } from './how-far.ts'
import { steps } from './step.tsx'

const places: Record<Left, [address: string, page?: string]> = {
  team: ['/teams/new'],
  backup: [SETTINGS, 'backups'],
  accounts: [SETTINGS, 'accounts'],
  agent: ['/crew'],
}

export function LeftForLater() {
  const isBuilt = useIsBuilt()
  const { copy } = useBasics()
  const howFar = useHowFar()
  const left = useLeft()
  const here = typeof copy === 'string' && howFar === 'over'
  const accounts = here && left.includes('accounts')
  const { answer: plans } = useAnswer(accounts ? ACCOUNTS : undefined, byCrew)
  useAskedOnReturn(ACCOUNTS, () => accounts)
  const { answer: keys } = useAnswer(accounts ? COMPANY_KEYS_OP : undefined, BY_KEYS)
  const { answer: backups } = useAnswer(here && left.includes('backup') ? BACKUPS : undefined, { parts: ['backups'] })
  const store = useStore()
  const off = useNotNow()
  const list = useNextLine()
  const hasBackup = !!backups?.second
  const hasAccount = !!keys?.keys.some(({ state }) => state === 'saved') || (plans?.going === null && plans.accounts.some((one) => {
    if (one.folder_problem) return false
    const { is } = stateOf(one)
    // A program with a sign-in check can also say “unknown” when the check failed.
    return is === 'plan' || is === 'own' || is === 'paid' || (is === 'unknown' && programs[one.program].who === null)
  }))
  // Once done, opening General needn't ask the programs about sign-ins again.
  useEffect(() => {
    if (off) return
    if (hasBackup) store.setPref(laterOf('backup'), false)
    if (hasAccount) store.setPref(laterOf('accounts'), false)
  }, [store, off, hasBackup, hasAccount])
  const skipped = left.filter((id) => {
    if (!isBuilt(...places[id])) return false
    if (id === 'backup') return backups !== undefined && !hasBackup
    if (id === 'accounts') return plans?.going === null && keys !== undefined && !hasAccount
    return true
  })
  if (!here || skipped.length === 0) return null
  return (
    <Setting id="left-for-later" name="Finish setting up" hint={skipped.length === 1 ? '1 step left.' : `${String(skipped.length)} steps left.`} wide>
      <ul className="prefs-later" ref={list}>
        {skipped.map((id) => {
          const [address, page] = places[id]
          const name = steps.find((step) => step.id === id)?.name ?? id
          const what = name.charAt(0).toLowerCase() + name.slice(1)
          return (
            <li key={id} data-key={id}>
              <strong>{name}</strong>
              <Button size="small" look="quiet" label={`Dismiss ${what}`} off={off} onPress={() => { store.setPref(laterOf(id), false) }}>Dismiss</Button>
              <Button size="small" label={`Set up ${what}`} href={addressOf(address, page ? { page } : {})}>Set up…</Button>
            </li>
          )
        })}
      </ul>
    </Setting>
  )
}
