import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Op } from '../../wire/Op.ts'
import type { UsualSignIn } from '../../wire/UsualSignIn.ts'
import type { WhichAccount } from '../../wire/WhichAccount.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { programs } from './words.ts'
import type { AiProgram } from '../../wire/AiProgram.ts'
import { LiveAddKeyDialog, LiveKeysSection, useCompanyKeys } from '../keys/live-keys.tsx'
import { AccountAdd, isWritingAnAccount } from './account-add.tsx'
import { accountDraft } from './account-draft.ts'
import { AccountRemove } from './account-remove.tsx'
import { AccountRename } from './account-rename.tsx'
import { LiveNotices } from './account-notices.tsx'
import { AccountsPage } from './accounts-page.tsx'
import { CrewScreen } from './head.tsx'
import { LiveHooks } from './live-hooks.tsx'
import { ACCOUNTS, askAgain, byCrew, byWork, CREW, useAfterYes, useAskedEvery, useAskedOnReturn, useClosesWithItsData, useClosesWithYes, useForgets } from './live-asks.ts'
import { useSignIns, type ToSignIn } from './sign-ins.ts'

// The page "AI accounts" with what the store has. Each program says itself how it is signed in,
// and the server asks them: that takes a few seconds. No key is ever typed here. An account that
// works with one has it in its program's own settings.

/** An answer that is older than this is asked for anew when somebody comes back to the window. */
const OLD = 60_000
/** While a sign-in is open in Terminal, or an account goes, it is asked this often. */
const FOLLOWS = 10_000
/** Nobody waits for it then, so nothing is asked by the clock. */
const NEVER = Number.MAX_SAFE_INTEGER

type Open =
  | { what: 'add' }
  | { what: 'rename'; which: WhichAccount }
  | { what: 'remove'; which: WhichAccount }

const isWhich = (account: AccountView, which: WhichAccount) => account.program === which.program && account.id === which.id

export function useLiveAccounts() {
  const store = useStore()
  const off = useNotNow()
  const { answer, problem } = useAnswer(ACCOUNTS, byCrew)
  const { signingIn, signIn, neverMind } = useSignIns(answer?.accounts)
  const [isAsking, setAsking] = useState(false)
  const askNow = () => {
    if (isAsking) return
    setAsking(true)
    store.askAgain(ACCOUNTS).then(() => { setAsking(false) }, () => { setAsking(false) })
  }
  // Nobody hears of a sign-in that is done. So it is asked often while one is open, and when
  // somebody comes back from Terminal.
  const isOpen = signingIn.length > 0
  // It may be done since somebody was here last.
  const onArrival = useEffectEvent(() => {
    if (isOpen) askAgain(store, ACCOUNTS)
  })
  useEffect(() => { onArrival() }, [])
  // Nobody hears either when an account that another window takes out has gone: until then the
  // answer still has it.
  const isGoing = answer !== undefined && answer.going !== null
  useAskedEvery(ACCOUNTS, isOpen || isGoing ? FOLLOWS : NEVER)
  const askedAt = answer?.asked_at ?? null
  const isOld = () => isOpen || (askedAt !== null && Date.now() - askedAt > OLD)
  useAskedOnReturn(ACCOUNTS, isOld)

  // Before the first answer nobody knows which names are taken.
  const addOff = off ?? (answer ? undefined : 'Waiting for your AI programs')
  return { answer, problem, off, addOff, signingIn, signIn, neverMind, isAsking, askNow, askedAt }
}

export function LiveAccounts() {
  const { crew } = useBasics()
  const { answer, problem, off, addOff, signingIn, signIn, neverMind, isAsking, askNow, askedAt } = useLiveAccounts()
  const writing = useDrafts('crew')
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => { setOpen((now) => (now === open ? null : now)) }
  useClosesWithItsData(open?.what === 'rename' || open?.what === 'remove', close)
  if (!answer && problem !== undefined) {
    return (
      <CrewScreen page="accounts">
        <div className="settings" data-place="accounts">
          <div>
            <div className="crew-empty"><Empty icon="key" title="Your accounts can’t be shown now">{problem}</Empty></div>
            <LiveKeysSection />
            <LiveHooks />
          </div>
        </div>
      </CrewScreen>
    )
  }
  const accounts = answer?.accounts ?? []
  const target = open && 'which' in open ? accounts.find((one) => isWhich(one, open.which)) : undefined
  return (
    <>
      <LiveNotices value>
      <AccountsPage
        accounts={accounts}
        crew={crew}
        signingIn={signingIn}
        writing={writing}
        askedAt={askedAt}
        isLoading={!answer}
        isAsking={isAsking}
        off={addOff}
        onAdd={() => { setOpen({ what: 'add' }) }}
        onSignIn={signIn}
        onNeverMind={neverMind}
        onAskAgain={askNow}
        onRename={(account) => { setOpen({ what: 'rename', which: { program: account.program, id: account.id } }) }}
        onRemove={(account) => { setOpen({ what: 'remove', which: { program: account.program, id: account.id } }) }}
        keys={<LiveKeysSection />}
        activity={<LiveHooks />}
      />
      </LiveNotices>
      {open?.what === 'add' && <Adding found={answer?.found} accounts={accounts} usual={answer?.usual ?? []} writing={writing} off={off} onClose={close} onAdded={signIn} />}
      {open?.what === 'rename' && (
        <Renaming key={`${open.which.program}:${String(open.which.id)}`} which={open.which} account={target} accounts={accounts} isLoaded={answer !== undefined} writing={writing} off={off} onClose={close} />
      )}
      {open?.what === 'remove' && (
        <Removing key={`${open.which.program}:${String(open.which.id)}`} account={target} accounts={accounts} crew={crew} writing={writing} off={off} onClose={close} />
      )}
    </>
  )
}

const ADDING: Op = { window: { add_account: { label: '', program: 'claude', own_key: false, usual: false } } }

interface AddingProps {
  isSettingUp?: boolean
  startWith?: AiProgram | undefined
  found?: readonly AiProgram[] | undefined
  accounts: readonly AccountView[]
  usual: readonly UsualSignIn[]
  writing: Drafting
  off: string | undefined
  onClose: () => void
  /** Its sign-in comes next. */
  onAdded: (account: ToSignIn) => void
}

export function Adding({ isSettingUp = false, startWith, found, accounts, usual, writing, off, onClose, onAdded }: AddingProps) {
  const { send, isSaving, refused, changed, forget } = useSend()
  const calls = useUnsaved()
  const wasSent = isOnItsWay(calls, ADDING)
  const afterYes = useAfterYes(onClose)
  useClosesWithYes(calls, ADDING, isWritingAnAccount, afterYes)
  const drafts = useForgets(writing, refused, changed)
  const { answer } = useCompanyKeys()
  const [key, setKey] = useState<{ company: string; done: () => void }>()
  if (key) return <LiveAddKeyDialog data={answer} company={key.company} onAdded={key.done} onClose={onClose} />
  return (
    <AccountAdd
      isSettingUp={isSettingUp}
      startWith={startWith}
      companies={answer?.companies}
      found={found}
      onKey={(company, done) => { setKey({ company, done }) }}
      accounts={accounts}
      usual={usual}
      writing={drafts}
      isSaving={isSaving || wasSent}
      off={off}
      refused={refused}
      onAdd={(account, then) => {
        send({ window: { add_account: account } }, (id) => {
          then()
          afterYes()
          const program = programs[account.program]
          // Restoring an existing sign-in must never sign in over it.
          if (!account.own_key && program.sign_in && (typeof id === 'number' || !program.usual && program.folder === null)) {
            onAdded({ id: typeof id === 'number' ? id : null, label: account.label, program: account.program })
          }
        })
      }}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
    />
  )
}

interface RenamingProps {
  which: WhichAccount
  account: AccountView | undefined
  accounts: readonly AccountView[]
  /** Before the first answer no account is there, and none of them is gone. */
  isLoaded: boolean
  writing: Drafting
  off: string | undefined
  onClose: () => void
}

function Renaming({ which, account, accounts, isLoaded, writing, off, onClose }: RenamingProps) {
  const undoing = useUndoing()
  const { send, isSaving, refused, shown, changed, forget } = useSend(undoing.sent)
  /** The name that a no spoke of. It is known here also when the no goes because somebody types on. */
  const [told, setTold] = useState<string>()
  if (shown !== undefined && shown !== told) setTold(shown)
  const calls = useUnsaved()
  const renaming: Op = { window: { rename_account: { account: which, from: '', label: '' } } }
  const wasSent = isOnItsWay(calls, renaming)
  const draft = accountDraft(which)
  const words = useForgets(writing, refused, changed)
  const afterYes = useAfterYes(onClose)
  useClosesWithYes(calls, renaming, (drafts) => drafts[draft] !== undefined, afterYes)
  const isGone = !account && !isSaving
  useLayoutEffect(() => {
    if (!isGone) return
    // What was written here since the account went is a name for nothing.
    if (isLoaded) writing.throwAway(draft)
    onClose()
  })
  if (!account) return null
  return (
    <AccountRename
      account={account}
      accounts={accounts}
      writing={words}
      isSaving={isSaving || wasSent}
      off={off}
      refused={refused}
      onRename={(label, then) => {
        // On a second try use the name in the refusal. The list may already have changed again.
        const from = told ?? writing.drafts[draft]?.from ?? account.label
        send({ window: { rename_account: { account: which, from, label } } }, (events) => {
          then()
          afterYes()
          undoing.changed(`Renamed “${from}” to “${label}”.`, events ?? [], [])
        })
      }}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
    />
  )
}

function Removing({
  account, accounts, crew, writing, off, onClose,
}: {
  account: AccountView | undefined
  accounts: readonly AccountView[]
  crew: readonly CrewView[]
  writing: Drafting
  off: string | undefined
  onClose: () => void
}) {
  const store = useStore()
  const { send, isSaving, refused, changed, forget } = useSend()
  const afterYes = useAfterYes(onClose)
  const { answer: members } = useAnswer(CREW, byWork)
  const isGone = !account && !isSaving
  useLayoutEffect(() => {
    if (isGone) onClose()
  })
  if (!account) return null
  return (
    <AccountRemove
      members={members}
      account={account}
      accounts={accounts}
      users={crew.filter((one) => one.account === account.label)}
      isSaving={isSaving}
      off={off}
      refused={refused}
      onChanged={() => { if (refused !== undefined) changed() }}
      onRemove={(moves) => {
        const { label, program, id, own_folder } = account
        send({ window: { remove_account: { account: { program, id }, moves } } }, (removed) => {
          writing.throwAway(accountDraft(account))
          afterYes()
          askAgain(store, ACCOUNTS)
          if (removed?.left) {
            toast({ text: `“${label}” is out of Nonlinear.`, note: removed.left, wrong: true, stays: true })
          } else {
            const note = removed?.sign_out_warning ?? (own_folder ? 'Its folder is in the Mac’s Trash.' : undefined)
            toast({ text: `“${label}” is out of Nonlinear.`, ...(note !== undefined && { note }) })
          }
        })
      }}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
    />
  )
}
