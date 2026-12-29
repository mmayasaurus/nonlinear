import { useEffect, useEffectEvent, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { Op } from '../../wire/Op.ts'
import { AccountAdd, isWritingAnAccount } from './account-add.tsx'
import { AccountsPage } from './accounts-page.tsx'
import { CrewScreen } from './head.tsx'
import { ACCOUNTS, askAgain, byCrew, useAfterYes, useAskedEvery, useAskedOnReturn, useClosesWithYes, useCrewLinks, useForgets } from './live-asks.ts'
import { useSignIns, type ToSignIn } from './sign-ins.ts'

// The page "AI accounts" with what the store has. Each program says itself how it is signed in,
// and the server asks them: that takes a few seconds. No key is ever typed here. An account that
// works with one has it in its program's own settings.

/** An answer that is older than this is asked for anew when somebody comes back to the window. */
const OLD = 60_000
/** While a sign-in is open in Terminal, it is asked this often. */
const FOLLOWS = 10_000
/** Nobody waits for it then, so nothing is asked by the clock. */
const NEVER = Number.MAX_SAFE_INTEGER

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
        onNeverMind={neverMind}
        onAskAgain={askNow}
      />
      {isAdding && <Adding accounts={accounts} writing={writing} off={off} onClose={() => { setAdding(false) }} onAdded={signIn} />}
    </>
  )
}

const ADDING: Op = { window: { add_account: { label: '', program: 'claude', own_key: false, usual: false } } }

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
  const calls = useUnsaved()
  const wasSent = isOnItsWay(calls, ADDING)
  const afterYes = useAfterYes(onClose)
  useClosesWithYes(calls, ADDING, isWritingAnAccount(writing.drafts), afterYes)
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
          afterYes()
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
