import { useId } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import { accountDraft } from './account-draft.ts'
import { No } from './no.tsx'
import './settings.css'

export interface AccountRenameProps {
  account: AccountView
  accounts: readonly AccountView[]
  /** The drafts of the page. The name is kept in them, also after "Cancel". */
  writing: Drafting
  /** Set it in the same moment as `onRename` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** What the server said against it, in its own words. Drop it when this closes and when it
      sends again. */
  refused?: string | undefined
  /** Call `then` after the server's yes: it puts away what was written. */
  onRename: (label: string, then: () => void) => void
  onClose: () => void
  returnTo?: ReturnTo
}

const alike = (name: string) => name.trim().normalize('NFKC').toLocaleLowerCase('en')
const LONGEST = 100
const isSame = (one: AccountView, other: AccountView) => one.program === other.program && one.id === other.id

/** Gives an AI account another name. Only the name changes; sign-in and agents stay as they are. */
export function AccountRename({
  account, accounts, writing, isSaving = false, off, refused, onRename, onClose, returnTo,
}: AccountRenameProps) {
  const name = accountDraft(account)
  const draft = writing.drafts[name]
  const label = draft?.text ?? account.label
  const form = useId()
  const wanted = label.trim()
  const isTaken = !isSaving && wanted !== '' && accounts.some((one) => !isSame(one, account) && alike(one.label) === alike(wanted))
  const tooLong = !isSaving && Array.from(wanted).length > LONGEST
  const trouble = isTaken
    ? 'You have one with this name. Choose another.'
    : tooLong
      ? `A name can have ${String(LONGEST)} letters at most.`
      : undefined
  const waits = wanted === '' || wanted === account.label || trouble !== undefined

  const save = () => {
    if (waits || isSaving || off !== undefined) return
    onRename(wanted, () => { writing.putAway(name, label, wanted) })
  }
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  return (
    <Dialog
      isOpen
      stays
      width={460}
      title={`Rename “${account.label}”`}
      onClose={close}
      note={refused !== undefined && !isSaving ? <No>{refused}</No> : undefined}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={waits} isPending={isSaving} off={off} type="submit" form={form}>
            Rename
          </Button>
        </>
      }
      {...(returnTo && { returnTo })}
    >
      <form
        id={form}
        className="account-rename"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <Field
          label="What do you want to call it?"
          width={300}
          autoFocus
          value={label}
          onChange={(text) => {
            // Put back by hand to what stands there: then nothing is written. While it is being
            // saved, the new name can stand there already, and a no would leave it nowhere else.
            if (text === account.label && (!isSaving || text === draft?.from)) writing.throwAway(name)
            else writing.write(name, text, account.label)
          }}
          error={trouble}
          off={whileAway(off)}
          autoComplete="off"
        />
        <p className="account-rename-note">
          {account.program === 'other'
            ? 'This changes the command your agents will use the next time they start.'
            : account.own_key
            ? 'Only the name changes. Your agents stay where they are.'
            : 'Only the name changes. You stay signed in, and your agents stay where they are.'}
        </p>
      </form>
    </Dialog>
  )
}
