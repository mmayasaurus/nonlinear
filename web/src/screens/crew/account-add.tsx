import { useId } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Draft, Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import type { NewAccount } from '../../wire/NewAccount.ts'
import { No } from './no.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { UsualSignIn } from '../../wire/UsualSignIn.ts'
import { inWords, programs } from './words.ts'
import './settings.css'

export interface AccountAddProps {
  accounts: readonly AccountView[]
  /** Each program's usual sign-in. One that was taken out of the list comes back before the
      program gets another account. */
  usual: readonly UsualSignIn[]
  /** The drafts of the page. The name and the program that somebody chose are kept in them,
      also after "Cancel". */
  writing: Drafting
  /** Set it in the same moment as `onAdd` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** What the server said against it, in its own words. It may be about anything. Drop it when
      this closes and when it sends again. */
  refused?: string | undefined
  /** Makes its folder. For one with a sign-in, the program's own then opens in Terminal. With
      `usual` the sign-in that is there already comes back, and nothing has to be opened. Call
      `then` after the server's yes: it puts away what was written. */
  onAdd: (account: NewAccount, then: () => void) => void
  onClose: () => void
}

/** The names of its two drafts. */
const NAME = 'account name'
const KIND = 'account kind'

/** Whether somebody began to add an account and didn't finish. */
export function isWritingAnAccount(drafts: Readonly<Record<string, Draft>>): boolean {
  return drafts[NAME] !== undefined || drafts[KIND] !== undefined
}

const kinds = [
  { id: 'claude', name: 'Claude', program: 'claude', own_key: false },
  { id: 'codex', name: 'Codex', program: 'codex', own_key: false },
  { id: 'glm', name: 'GLM', program: 'claude', own_key: true },
  { id: 'antigravity', name: 'Gemini, in Antigravity', program: 'antigravity', own_key: false },
] as const
type Kind = (typeof kinds)[number]

/** Adding another account, for a program that is there already or for a new one. What is
    written in it is a draft, so it can be closed at any time. */
export function AccountAdd({ accounts, usual, writing, isSaving = false, off, refused, onAdd, onClose }: AccountAddProps) {
  const picked = writing.drafts[KIND]?.text ?? 'claude'
  /** Nothing as long as nobody has written one. Then it goes along with the kind. */
  const typed = writing.drafts[NAME]?.text
  const form = useId()

  const countOf = ({ program, own_key }: Kind) =>
    accounts.filter((one) => one.program === program && one.own_key === own_key).length
  const kind = kinds.find(({ id }) => id === picked) ?? kinds[0]
  const back = kind.own_key ? undefined : usual.find((one) => one.program === kind.program && !one.is_listed)
  const free = back?.label ?? freeLabel(kind.name, countOf(kind), accounts)
  const label = typed ?? free
  const wanted = label.trim()
  const isTaken = accounts.some((one) => one.label.toLowerCase() === wanted.toLowerCase())
  // While it is on its way the new account may arrive in the list before the answer does.
  const trouble = isTaken && !isSaving ? 'You have one with this name. Choose another.' : undefined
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
    const sent = [[NAME, typed], [KIND, writing.drafts[KIND]?.text]] as const
    onAdd({ label: wanted, program: kind.program, own_key: kind.own_key, usual: back !== undefined }, () => {
      for (const [name, text] of sent) if (text !== undefined) writing.putAway(name, text)
    })
  }
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  return (
    <Dialog
      isOpen
      stays
      onClose={close}
      title="Add an account"
      sub="Another account for the same program stays signed in beside the first."
      note={refused !== undefined && !isSaving
        ? <No>{refused}</No>
        : back
          ? `This is the sign-in that ${programs[back.program].name} itself uses on this Mac.`
          : 'It gets a folder of its own, which isn’t in your backups.'}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={waits} isPending={isSaving} off={off} type="submit" form={form}>
            {kind.own_key || back ? 'Add it' : 'Add and sign in…'}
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
          value={kind.id}
          onChange={(id) => {
            if (id === 'claude') writing.throwAway(KIND)
            else writing.write(KIND, id, undefined, 'choice')
          }}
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
          onChange={(text) => {
            // Put back by hand to what stood there: then nothing is written.
            if (text === free) writing.throwAway(NAME)
            else writing.write(NAME, text)
          }}
          error={trouble}
          off={whileAway(off)}
          autoComplete="off"
        />
      </form>
    </Dialog>
  )
}

/** "Codex" for the first, "Claude, account 3" for the third, and never one that is there. */
function freeLabel(name: string, count: number, accounts: readonly AccountView[]): string {
  const isFree = (label: string) => !accounts.some((one) => one.label.toLowerCase() === label.toLowerCase())
  if (count === 0 && isFree(name)) return name
  let next = Math.max(2, count + 1)
  while (!isFree(`${name}, account ${String(next)}`)) next++
  return `${name}, account ${String(next)}`
}
