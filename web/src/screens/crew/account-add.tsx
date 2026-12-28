import { useId, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { AiProgram } from '../../wire/AiProgram.ts'
import type { Account } from './types.ts'
import { inWords } from './words.ts'
import './settings.css'

/** A kind of account that can be added. */
export interface NewAccount {
  label: string
  program: AiProgram
  /** It works with a key from a plan, which the owner puts in. */
  own_key: boolean
}

export interface AccountAddProps {
  accounts: readonly Account[]
  isSaving?: boolean
  off?: string | undefined
  /** What the server said against it, in its own words. */
  refused?: string | undefined
  /** Makes its folder. For one with a sign-in, the program's own then opens in Terminal. */
  onAdd: (account: NewAccount) => void
  onClose: () => void
}

const kinds = [
  { id: 'claude', name: 'Claude', program: 'claude', own_key: false },
  { id: 'codex', name: 'Codex', program: 'codex', own_key: false },
  { id: 'glm', name: 'GLM', program: 'claude', own_key: true },
  { id: 'antigravity', name: 'Gemini, in Antigravity', program: 'antigravity', own_key: false },
] as const
type Kind = (typeof kinds)[number]

/** Adding another account, for a program that is there already or for a new one. Show it only
    while it is open, so that it begins anew each time. */
export function AccountAdd({ accounts, isSaving = false, off, refused, onAdd, onClose }: AccountAddProps) {
  const [picked, setPicked] = useState<Kind['id']>('claude')
  /** Nothing as long as nobody has written one. Then it goes along with the kind. */
  const [typed, setTyped] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const form = useId()

  const countOf = ({ program, own_key }: Kind) =>
    accounts.filter((one) => one.program === program && one.own_key === own_key).length
  const kind = kinds.find(({ id }) => id === picked) ?? kinds[0]
  const label = typed ?? freeLabel(kind.name, countOf(kind), accounts)
  const wanted = label.trim()
  const isTaken = accounts.some((one) => one.label.toLowerCase() === wanted.toLowerCase())
  const trouble = isTaken ? 'You have one with this name. Choose another.' : sent === label ? refused : undefined
  const waits = wanted === '' || trouble !== undefined

  const note = (one: Kind) => {
    if (one.own_key) return 'Works with a key from your plan. Its maker’s guide shows where to put it.'
    const count = countOf(one)
    if (one.program === 'antigravity' && count > 0) {
      return 'Google keeps one sign-in for the whole Mac, so there can’t be a second one.'
    }
    return `You have ${count === 0 ? 'none yet' : inWords(count)}`
  }
  const save = () => {
    if (waits || isSaving || off !== undefined) return
    setSent(label)
    onAdd({ label: wanted, program: kind.program, own_key: kind.own_key })
  }
  return (
    <Dialog
      isOpen
      stays
      onClose={onClose}
      title="Add an account"
      sub="Another account for the same program stays signed in beside the first."
      note="It gets a folder of its own, which isn’t in your backups."
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={waits} isPending={isSaving} off={off} type="submit" form={form}>
            {kind.own_key ? 'Add it' : 'Add and sign in…'}
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="account-add"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <Choices
          label="Which program?"
          hideLabel
          value={picked}
          onChange={setPicked}
          choices={kinds.map((one) => {
            const isDisabled = one.program === 'antigravity' && countOf(one) > 0
            const icon = <Icon name={one.own_key ? 'key' : 'person'} size={22} color={isDisabled ? 'mut' : 'acc'} />
            return { id: one.id, name: one.name, note: note(one), icon, isDisabled }
          })}
        />
        <Field
          label="What do you want to call it?"
          width={300}
          value={label}
          onChange={setTyped}
          error={trouble}
          autoComplete="off"
        />
      </form>
    </Dialog>
  )
}

/** "Codex" for the first, "Claude, account 3" for the third, and never one that is there. */
function freeLabel(name: string, count: number, accounts: readonly Account[]): string {
  const isFree = (label: string) => !accounts.some((one) => one.label.toLowerCase() === label.toLowerCase())
  if (count === 0 && isFree(name)) return name
  let next = Math.max(2, count + 1)
  while (!isFree(`${name}, account ${String(next)}`)) next++
  return `${name}, account ${String(next)}`
}
