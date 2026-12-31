import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import { programs } from './words.ts'
import { stateOf } from './account-state.tsx'

// The sign-ins that are open in Terminal. They belong to the window and not to a page: whoever
// looks at the crew meanwhile finds them open when they come back. A reload forgets them.

export type ToSignIn = Pick<AccountView, 'id' | 'label' | 'program'>

/** Which account it is. Its name can change. */
const keyOf = ({ id, program }: Pick<AccountView, 'id' | 'program'>) => `${program} ${String(id)}`

const UNCLEAR_FOR = 600_000

class SignIns {
  /** By `keyOf`. */
  #open: ReadonlySet<string> = new Set()
  readonly #listeners = new Set<() => void>()
  /** Of the last answer: the answer itself, and whose program didn't say how it is signed in. */
  #last: { accounts: readonly AccountView[]; unknown: ReadonlySet<string> } = { accounts: [], unknown: new Set() }
  /** Those whose program gave an unclear answer when the sign-in was opened, and since when. */
  readonly #unclear = new Map<string, number>()
  /** On their way to the Mac: a second press opens no second Terminal. */
  readonly asked = new Set<string>()

  readonly open = () => this.#open
  readonly subscribe = (tell: () => void) => {
    this.#listeners.add(tell)
    return () => { this.#listeners.delete(tell) }
  }
  readonly begin = (key: string) => {
    if (this.#last.unknown.has(key)) this.#unclear.set(key, Date.now())
    else this.#unclear.delete(key)
    this.#set(new Set([...this.#open, key]))
  }
  readonly end = (keys: readonly string[]) => {
    if (keys.some((key) => this.#open.has(key))) this.#set(new Set([...this.#open].filter((key) => !keys.includes(key))))
  }
  /** One is over as soon as its line says anything else than that somebody has to sign in. That
      a program didn't say it counts only the second time in a row: on a busy Mac it can be late
      once. If a known program's answer was unclear before, that is nothing new, and it is followed
      for ten minutes. Antigravity never says it once somebody is signed in. */
  readonly hear = (accounts: readonly AccountView[]) => {
    const unknown = new Set(accounts.filter((one) => stateOf(one).is === 'unknown').map(keyOf))
    const { accounts: last, unknown: before } = this.#last
    this.#last = { accounts, unknown: accounts === last ? before : unknown }
    const isOver = (one: AccountView) => {
      const { is } = stateOf(one)
      if (one.folder_problem) return true
      if (is === 'unknown' && !programs[one.program].who) return false
      if (is === 'unknown' && programs[one.program].tried && Date.now() - (this.#unclear.get(keyOf(one)) ?? 0) < UNCLEAR_FOR) return false
      return is === 'unknown' ? accounts !== last && before.has(keyOf(one)) : is !== 'paid' && is !== 'out'
    }
    this.end(accounts.filter(isOver).map(keyOf))
  }
  #set(to: ReadonlySet<string>) {
    this.#open = to
    for (const tell of [...this.#listeners]) tell()
  }
}

const ofWindow = new WeakMap<Store, SignIns>()
function signInsOf(store: Store): SignIns {
  const those = ofWindow.get(store) ?? new SignIns()
  ofWindow.set(store, those)
  return those
}

/** Opening a program's own sign-in, and which of them are open. One is over when its program
    says so, see `hear`, or with "Never mind". */
export function useSignIns(accounts: readonly AccountView[] | undefined) {
  const store = useStore()
  const those = signInsOf(store)
  const open = useSyncExternalStore(those.subscribe, those.open)
  useEffect(() => {
    if (accounts) those.hear(accounts)
  }, [those, accounts, open])
  const signIn = useCallback((account: ToSignIn) => {
    const key = keyOf(account)
    if (those.asked.has(key)) return
    those.asked.add(key)
    those.begin(key)
    store.call({ window: { sign_in: { to: { ai: { program: account.program, account: account.id } } } } }).then(
      () => { those.asked.delete(key) },
      (why: unknown) => {
        those.asked.delete(key)
        those.end([key])
        toast({ text: `The sign-in for ${account.label} wasn’t opened.`, note: why instanceof Error ? why.message : String(why), wrong: true })
      },
    )
  }, [store, those])
  return {
    /** The names of those whose sign-in is open. One that was just added may not be in the list yet. */
    signingIn: useMemo(() => (accounts ?? []).filter((one) => open.has(keyOf(one))).map(({ label }) => label), [accounts, open]),
    signIn,
    neverMind: (account: ToSignIn) => { those.end([keyOf(account)]) },
  }
}
