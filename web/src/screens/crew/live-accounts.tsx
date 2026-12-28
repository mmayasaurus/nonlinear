import { useCallback, useEffect, useRef, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { Op } from '../../wire/Op.ts'
import { useKept } from '../shell/around.ts'
import { AccountAdd } from './account-add.tsx'
import { AccountsPage } from './accounts-page.tsx'
import { CrewScreen } from './head.tsx'
import { ACCOUNTS, byCrew, closeAfterYes, isOnItsWay, useAskedEvery, useAskedOnReturn, useCrewLinks, useForgets } from './live-asks.ts'

// The page "AI accounts" with what the store has. Each program says itself how it is signed in,
// and the server asks them: that takes a few seconds. No key is ever typed here. An account that
// works with one has it in its program's own settings.

/** An answer that is older than this is asked for anew when somebody comes back to the window. */
const OLD = 60_000
/** While a sign-in is open in Terminal, it is asked this often. */
const FOLLOWS = 10_000
/** Nobody waits for it then, so nothing is asked by the clock. */
const NEVER = Number.MAX_SAFE_INTEGER

type ToSignIn = Pick<AccountView, 'id' | 'label' | 'program'>

export function LiveAccounts() {
  const store = useStore()
  const { crew } = useBasics()
  const off = useNotNow()
  const links = useCrewLinks()
  const { answer, problem } = useAnswer(ACCOUNTS, byCrew)
  const writing = useDrafts('crew')
  const [isAdding, setAdding] = useState(false)
  const { signingIn, signIn, neverMind } = useSignIns(answer?.accounts)
  const [isAsking, setAsking] = useState(false)
  const askAgain = () => {
    if (isAsking) return
    setAsking(true)
    store.askAgain(ACCOUNTS).then(() => { setAsking(false) }, () => { setAsking(false) })
  }
  // Nobody hears of a sign-in that is done. So it is asked often while one is open, and when
  // somebody comes back from Terminal.
  const isOpen = signingIn.length > 0
  useAskedEvery(ACCOUNTS, isOpen ? FOLLOWS : NEVER)
  const askedAt = answer?.asked_at ?? null
  const isOld = () => isOpen || (askedAt !== null && Date.now() - askedAt > OLD)
  useAskedOnReturn(ACCOUNTS, isOld)

  if (!answer && problem !== undefined) {
    return (
      <CrewScreen page="accounts" links={links}>
        <div className="crew-empty"><Empty icon="key" title="Your accounts can’t be shown now">{problem}</Empty></div>
      </CrewScreen>
    )
  }
  const accounts = answer?.accounts ?? []
  return (
    <>
      <AccountsPage
        accounts={accounts}
        crew={crew}
        links={links}
        signingIn={signingIn}
        writing={writing}
        askedAt={askedAt}
        isAsking={isAsking}
        // Before the first answer nobody knows which names are taken.
        off={off ?? (answer ? undefined : 'Not before your AI programs have answered')}
        onAdd={() => { setAdding(true) }}
        onSignIn={signIn}
        onNeverMind={({ label }) => { neverMind(label) }}
        onAskAgain={askAgain}
      />
      {isAdding && <Adding accounts={accounts} writing={writing} off={off} onClose={() => { setAdding(false) }} onAdded={signIn} />}
    </>
  )
}

/** The sign-ins that are open in Terminal, by the names of their accounts. One goes when its
    program says that it is signed in, or with "Never mind". */
function useSignIns(accounts: readonly AccountView[] | undefined) {
  const store = useStore()
  const [kept, setKept] = useKept<readonly string[]>('signing-in', [])
  const now = useRef(kept)
  const change = useCallback((to: readonly string[]) => {
    now.current = to
    setKept(to)
  }, [setKept])
  const neverMind = useCallback((label: string) => { change(now.current.filter((one) => one !== label)) }, [change])
  useEffect(() => {
    const isIn = (label: string) => accounts?.some((one) => one.label === label && one.signed_in === 'plan') === true
    if (now.current.some(isIn)) change(now.current.filter((label) => !isIn(label)))
  }, [accounts, change])
  /** On their way to the Mac: a second press opens no second Terminal. */
  const asked = useRef(new Set<string>())
  const signIn = ({ id, label, program }: ToSignIn) => {
    if (asked.current.has(label)) return
    asked.current.add(label)
    // Whoever is signed in with a plan stays so until its program says something else.
    const isIn = accounts?.some((one) => one.label === label && one.signed_in === 'plan') === true
    if (!isIn && !now.current.includes(label)) change([...now.current, label])
    store.call({ window: { sign_in: { to: { ai: { program, account: id } } } } }).then(
      () => { asked.current.delete(label) },
      (why: unknown) => {
        asked.current.delete(label)
        neverMind(label)
        toast({ text: `The sign-in for ${label} wasn’t opened.`, note: why instanceof Error ? why.message : String(why), wrong: true })
      },
    )
  }
  return { signingIn: kept, signIn, neverMind }
}

const isAddingOne = (op: Op) => typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'add_account' in op.window

interface AddingProps {
  accounts: readonly AccountView[]
  writing: Drafting
  off: string | undefined
  onClose: () => void
  /** Its sign-in comes next. */
  onAdded: (account: ToSignIn) => void
}

function Adding({ accounts, writing, off, onClose, onAdded }: AddingProps) {
  const { send, isSaving, refused, forget } = useSend()
  const wasSent = isOnItsWay(useUnsaved(), isAddingOne)
  return (
    <AccountAdd
      accounts={accounts}
      writing={useForgets(writing, refused, forget)}
      isSaving={isSaving || wasSent}
      off={off}
      refused={refused}
      onAdd={(account, then) => {
        send({ window: { add_account: account } }, (id) => {
          then()
          closeAfterYes(onClose)
          if (id !== undefined && !account.own_key) onAdded({ id, label: account.label, program: account.program })
        })
      }}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
    />
  )
}
