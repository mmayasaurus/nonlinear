import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import type { AccountMove } from '../../wire/AccountMove.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import { accountChoice, stateOf } from './account-state.tsx'
import { No } from './no.tsx'
import { doingNow, inWords, programs } from './words.ts'
import './settings.css'

export interface AccountRemoveProps {
  account: AccountView
  accounts: readonly AccountView[]
  /** Active agents who currently run on this account. Retired agents lose it by themselves. */
  members?: readonly CrewMember[] | undefined
  users: readonly CrewView[]
  isSaving?: boolean
  off?: string | undefined
  refused?: string | undefined
  onRemove: (moves: AccountMove[]) => void
  onChanged?: () => void
  onClose: () => void
  returnTo?: ReturnTo
}

const isSame = (one: AccountView, other: AccountView) => one.program === other.program && one.id === other.id
const keyOf = ({ program, id }: Pick<AccountView, 'program' | 'id'>) => `${program}:${id === null ? 'usual' : String(id)}`
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The question before taking an AI account out of Nonlinear. Every active agent on it gets another
    account in the same step; its own folder is signed out (when it uses a sign-in) and goes to the
    Mac's Trash, while the account at its company stays as it is. */
export function AccountRemove({
  account, accounts, users, members, isSaving = false, off, refused, onRemove, onChanged, onClose, returnTo,
}: AccountRemoveProps) {
  const [picked, setPicked] = useState<Readonly<Record<number, string>>>({})
  const others = accounts.filter((one) => !isSame(one, account))
  const choices: PickerChoice<string>[] = others.map((one) => {
    const choice = accountChoice(one)
    return { ...choice, id: keyOf(one), note: choice.note ?? stateOf(one).words }
  })
  const byKey = new Map(others.map((one) => [keyOf(one), one]))
  const choiceOf = (crewId: number): string | null => {
    const key = picked[crewId]
    return key !== undefined && byKey.has(key) ? key : null
  }
  const chosenKeys = users.map((one) => choiceOf(one.id))
  const [firstChosen] = chosenKeys
  const allSame: string | null = firstChosen !== undefined && firstChosen !== null && chosenKeys.every((one) => one === firstChosen)
    ? firstChosen
    : null
  const missing = users.some((one) => choiceOf(one.id) === null)
  const cannotMove = users.length > 0 && others.length === 0
  const held = account.held
  const activity = (id: number, onShift: boolean) => {
    if (!onShift) return 'Program still open on it'
    const work = members?.find(({ crew }) => crew.id === id)?.work
    const doing = work && doingNow(work, true)
    return doing && doing.color !== 'mut' ? doing.words : 'Still at work on it'
  }

  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const remove = () => {
    if (missing || cannotMove || held !== null || isSaving || off !== undefined) return
    const moves: AccountMove[] = []
    for (const one of users) {
      const target = byKey.get(choiceOf(one.id) ?? '')
      if (!target) return
      moves.push({ crew: one.id, account: { program: target.program, id: target.id } })
    }
    onRemove(moves)
  }

  const { name: programName, maker } = programs[account.program]
  const company = account.program === 'other' ? 'The command stays on this Mac.' : account.own_key
    ? `Your ${account.family} account stays as it is.`
    : `Your account at ${maker} stays as it is.`
  const sub = users.length === 0
    ? 'No agents use this account.'
    : users.length === 1
      ? 'One agent uses this account. Choose another account for that agent.'
      : `${capital(inWords(users.length))} agents use this account. Choose a new account for each.`
  const confirm = users.length === 0
    ? 'Remove from Nonlinear'
    : `Remove and reassign ${users.length === 1 ? '1 agent' : `${String(users.length)} agents`}`

  return (
    <Dialog
      isOpen
      stays
      width={620}
      title={`Remove “${account.label}” from Nonlinear?`}
      sub={sub}
      onClose={close}
      note={
        refused !== undefined && !isSaving
          ? <No>{refused}</No>
          : held !== null
            ? <span className="account-remove-held"><Words>{held}</Words></span>
            : account.id === null
              ? 'You can add it again with “Add an account”.'
              : 'This can’t be undone.'
      }
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button
            look="primary"
            isDisabled={missing || cannotMove}
            isPending={isSaving}
            off={off ?? (held ?? undefined)}
            onPress={remove}
          >
            {confirm}
          </Button>
        </>
      }
      {...(returnTo && { returnTo })}
    >
      <div className="account-remove">
        {users.length > 0 && (
          cannotMove ? (
            <p className="account-remove-note">
              Add another account first so you can move {users.length === 1 ? 'this agent' : 'these agents'} there.
            </p>
          ) : (
            <ul className="account-remove-list" aria-label="New accounts for these agents">
              {users.length > 1 && (
                <li className="account-remove-all">
                  <span>All at once</span>
                  <Picker<string> width={440}
                    label={`Choose an account for ${users.length === 2 ? 'both' : `all ${inWords(users.length)}`}`}
                    none={`Choose for ${users.length === 2 ? 'both' : `all ${inWords(users.length)}`}`}
                    look="field"
                    size="medium"
                    choices={choices}
                    value={allSame}
                    off={off}
                    onChange={(to) => {
                      onChanged?.()
                      setPicked(Object.fromEntries(users.map((one) => [one.id, to])))
                    }}
                  />
                </li>
              )}
              {users.map((one) => {
                const work = account.at_work.find(({ id }) => id === one.id)
                return (
                  <li key={one.id}>
                    <Portrait name={one.name} face={one.portrait} size={34} silent />
                    <span className="account-remove-who">
                      <strong><Words>{one.name}</Words></strong>
                      {work ? (
                        <span className="account-remove-busy">
                          {activity(one.id, work.on_shift)}
                        </span>
                      ) : (
                        <span className="account-remove-quiet">Not at work now</span>
                      )}
                    </span>
                    <Picker<string> width={440}
                      label={`Account for ${one.name}`}
                      none="Choose an account"
                      look="field"
                      size="medium"
                      choices={choices}
                      value={choiceOf(one.id)}
                      off={off}
                      onChange={(to) => {
                        onChanged?.()
                        setPicked((now) => ({ ...now, [one.id]: to }))
                      }}
                    />
                  </li>
                )
              })}
            </ul>
          )
        )}
        {account.at_work.filter(({ id }) => !users.some((one) => one.id === id)).map((one) => (
          <p key={one.id} className="account-remove-busy"><Words>{one.name}</Words> · {activity(one.id, one.on_shift)}</p>
        ))}
        <div className="account-remove-facts">
          <div className="account-remove-fact">
            <Icon name="folder" size={20} color="mut" />
            <p>
              {account.program === 'other' ? 'This removes the command from the list. Your program and its files stay where they are.' : account.own_folder ? (
                account.own_key || !programs[account.program].sign_out ? (
                  <>
                    <strong>This account’s folder moves to your Mac’s Trash.</strong> The folder contains your settings and past conversations.
                    Nonlinear deletes nothing. {programs[account.program].sign_in && !account.own_key && 'Sign out in the program first.'}
                  </>
                ) : (
                  <>
                    <strong>{programName} signs out in this account’s folder, and the folder goes to the Mac’s Trash.</strong>{' '}
                    The folder contains your past conversations. Nonlinear deletes nothing.
                  </>
                )
              ) : (
                <>
                  <strong>Removing this account leaves its sign-in folder untouched and keeps you signed in on this Mac.</strong> Only the entry in Nonlinear is removed.
                </>
              )}
            </p>
          </div>
          {account.sign_out_warning !== null && (
            <div className="account-remove-fact">
              <Icon name="away" size={20} color="prog" />
              <p><Words>{account.sign_out_warning}</Words></p>
            </div>
          )}
          <div className="account-remove-fact">
            <Icon name="stats" size={20} color="mut" />
            <p>{company} Past usage still counts toward your totals.</p>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
