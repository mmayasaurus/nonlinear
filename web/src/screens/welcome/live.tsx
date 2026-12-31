import { useEffect, useRef, useState } from 'react'
import { listed } from '../../parts/listed.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useDrafts, useNotNow, usePref, useSend, useStore } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { SharedBasics, Store } from '../../store/store.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { AiProgram } from '../../wire/AiProgram.ts'
import type { Op } from '../../wire/Op.ts'
import { BACKUPS } from '../backups/second-folder.ts'
import { isWritingAnAccount } from '../crew/account-add.tsx'
import { firstAccount, toSend } from '../crew/agent-draft.ts'
import { Adding, useLiveAccounts } from '../crew/live-accounts.tsx'
import { useAskedOnReturn } from '../crew/live-asks.ts'
import { useLook } from '../find/look.ts'
import { LiveAddKeyDialog, useCompanyKeys } from '../keys/live-keys.tsx'
import { useNonLink } from '../preferences/non-link.ts'
import { useOwnersName } from '../preferences/owners-name.ts'
import { useGo } from '../shell/router.tsx'
import { goOn, leaveForLater, useHowFar, useLeft, type HowFar } from './how-far.ts'
import { firstToTry, StartAccounts, StartAgent, StartBackup, StartTeam, StartYou } from './welcome.tsx'

// The first start, with what the store has. What is written in a step is a draft, and which step
// is open is kept too. So whoever closes the window in the middle goes on right there.

/** The drafts of the steps are kept under this. The owner's name has its own, the one that
    Preferences shows too. */
const ABOUT = 'welcome'

export function Welcome() {
  const go = useGo()
  const store = useStore()
  const howFar = useHowFar()
  const left = useLeft()
  /** The step to which this window has gone by itself, or with which it began. */
  const own = useRef(howFar)
  const around: Shared = {
    left,
    isMoved: () => own.current !== howFar,
    onNext: (from, to) => {
      const before = own.current
      // Noted first: the next step looks at it as soon as it is there.
      own.current = to
      if (!goOn(store, from, to)) own.current = before
    },
  }
  const isOver = howFar === 'over'
  useEffect(() => {
    if (!isOver) return
    const unused = lastWords(store)
    // It stays until somebody has read it: no page shows these words any more.
    if (unused.length > 0) {
      toast({
        text: 'Some text you entered during setup wasn’t used.',
        note: `${listed(unused.map((text) => `“${text}”`))}. Copy it if you still need it.`,
        icon: 'write',
        stays: true,
      })
    }
    go.to('/', { instead: true })
  }, [isOver, go, store])
  switch (howFar) {
    case 'over':
      return null
    case 'team':
      return <Team {...around} />
    case 'backup':
      return <Backup {...around} />
    case 'accounts':
    case 'agent':
      return <Accounts {...around} step={howFar} />
    default:
      return <You {...around} />
  }
}

/** Once the first start is over: what was used, or only picked, is no draft any more. Any other words
    stay as they are, whichever window they were written in, and are given back to be said. */
function lastWords(store: Store): string[] {
  const { teams = [], crew = [] } = store.basics() ?? {}
  const used: Record<string, readonly string[]> = {
    team: teams.map(({ name }) => name), prefix: teams.map(({ prefix }) => prefix), agent: crew.map(({ name }) => name),
  }
  const { drafts } = store.drafts(ABOUT)
  return ['team', 'prefix', 'folder', 'agent'].flatMap((name) => {
    const text = drafts[name]?.text.trim()
    if (text === undefined) return []
    if (text !== '' && used[name]?.includes(text) === false) return [text]
    store.write(ABOUT, name, null)
    return []
  })
}

interface Shared {
  left: readonly HowFar[]
  isMoved: () => boolean
  /** Goes on from this step to that one. It is called once the server has what was asked, also if
      the window shows something else by then. */
  onNext: (from: HowFar, to: HowFar) => void
}

function You({ onNext, ...shared }: Shared) {
  const name = useOwnersName(true)
  const off = useNotNow()
  return (
    <StartYou
      {...shared}
      isGoing={name.isWaiting}
      error={name.refused?.name === name.writing.value.trim() ? name.refused.why : null}
      off={off}
      name={name.writing.value}
      onName={name.writing.onChange}
      onGo={() => {
        name.save(() => {
          onNext('you', 'team')
        })
      }}
    />
  )
}

type IsThere = (now: Pick<SharedBasics, 'teams' | 'crew'>) => boolean

/** The server has said no to this, maybe because another window asked for the very same first, or
    this one did before it was loaded anew. Then it is there, and the step is done. */
function hearANo(store: Store, op: Op, isThere: IsThere, then: () => void) {
  const its = () => store.unsaved().find((one) => one.before === undefined && same(one.op, op))
  const key = its()?.key
  if (key === undefined) return
  // Until it is known, nobody else says that it wasn't done.
  const isAsked = store.showsItself((one) => one.key === key && one.needsYou)
  const ends = store.subscribe(() => {
    const one = its()
    if (one?.key === key && !one.needsYou) return
    ends()
    if (one?.key !== key) {
      isAsked()
      return
    }
    // The server knows it, and this window may not have heard it yet.
    store
      .call({ window: 'basics' })
      .then(
        (now) => {
          if (!isThere(now)) return
          its()?.drop()
          then()
        },
        () => {
          // Then the no stays, and is said.
        },
      )
      .finally(isAsked)
  })
}

/** What a step sends. A no goes away with the next letter that is written there, but for one that
    may have been done. */
function useStep() {
  const store = useStore()
  const sending = useSend()
  const { drafts, write, putAway } = useDrafts(ABOUT)
  return {
    ...sending,
    putAway,
    textOf: (name: string) => drafts[name]?.text,
    write: (name: string) => (text: string) => {
      sending.changed()
      write(name, text)
    },
    /** Sends what makes something new, unless that is there already: then it was sent before the
        window was loaded anew, and only the answer never came. */
    make: (op: Op, isThere: IsThere, then: () => void) => {
      const now = store.basics()
      if (now && isThere(now)) {
        sending.forget()
        then()
        return
      }
      if (store.unsaved().some((one) => !one.needsYou && same(one.op, op))) return
      sending.send(op, then)
      hearANo(store, op, isThere, then)
    },
  }
}

function Team({ onNext, ...shared }: Shared) {
  const store = useStore()
  const { make, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  const [name, prefix] = [textOf('team'), textOf('prefix')]
  return (
    <StartTeam
      {...shared}
      isGoing={isSaving}
      error={refused ?? null}
      off={off}
      name={name ?? ''}
      onName={write('team')}
      prefix={prefix ?? null}
      onPrefix={write('prefix')}
      onGo={(team) => {
        const isThere: IsThere = ({ teams }) => teams.some((one) => one.prefix === team.prefix && one.name === team.name)
        make({ owner: { add_team: team } }, isThere, () => {
          if (name !== undefined) putAway('team', name)
          if (prefix !== undefined) putAway('prefix', prefix)
          onNext('team', 'backup')
        })
      }}
      onLater={() => {
        forget()
        leaveForLater(store, 'team')
        onNext('team', 'backup')
      }}
    />
  )
}

function Backup({ onNext, ...shared }: Shared) {
  const store = useStore()
  const { send, isSaving, refused, shown, changed, forget, textOf, write, putAway } = useStep()
  /** The folder that a no spoke of. This step shows no earlier choice until then, and choosing
      another one here takes the no away. */
  const [told, setTold] = useState<string | null>(null)
  if (shown !== undefined && shown !== told) setTold(shown)
  const off = useNotNow()
  const path = textOf('folder')
  const { answer, problem: why } = useAnswer(BACKUPS, { parts: ['backups'] })
  useAskedOnReturn(BACKUPS)
  // Only an answer of "on" comes with a folder that the server can use.
  const cloud = answer?.cloud
  const drive = typeof cloud === 'object' ? cloud.on : undefined
  // Check the draft too, in case the window was closed after the folder was picked.
  const place = useLook(path === undefined ? undefined : { window: { look_at_folder: { folder: path } } }, { parts: ['backups'] })
  const [problem, setProblem] = useState<string | null>(null)
  const isChoosing = useRef(false)
  const onChooseFolder = () => {
    if (isChoosing.current) return
    isChoosing.current = true
    setProblem(null)
    store
      .call({ window: { pick_folder: { why: 'Choose a folder for the second copy of your backups' } } })
      .then(
        (folder) => {
          if (folder !== null) write('folder')(folder)
        },
        (why: unknown) => {
          setProblem(why instanceof Error ? why.message : String(why))
        },
      )
      .finally(() => {
        isChoosing.current = false
      })
  }
  return (
    <StartBackup
      {...shared}
      isGoing={isSaving}
      error={refused ?? problem ?? why ?? null}
      off={off}
      cloud={drive !== undefined ? 'on' : cloud === 'off' ? 'off' : null}
      folder={path === undefined ? null : {
        path,
        isSameDisk: place?.answer?.state === 'same_disk',
        isChecking: !place?.answer && !place?.problem,
        problem: place?.problem ?? place?.answer?.why ?? undefined,
      }}
      onChange={() => {
        changed()
        setProblem(null)
      }}
      onChooseFolder={onChooseFolder}
      onGo={(where) => {
        const folder = 'folder' in where ? where.folder : drive
        if (folder === undefined) return
        send({ owner: { set_second_backup_folder: { folder, from: told } } }, () => {
          if (path !== undefined) putAway('folder', path)
          onNext('backup', 'accounts')
        })
      }}
      onLater={() => {
        forget()
        leaveForLater(store, 'backup')
        onNext('backup', 'accounts')
      }}
    />
  )
}

function Agent({ accounts, hasKey, problem, onNext, ...shared }: Shared & { accounts: readonly AccountView[] | undefined; hasKey: boolean; problem: string | undefined }) {
  const go = useGo()
  const store = useStore()
  const { make, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  const { non, unchecked, make: link } = useNonLink('Couldn’t create the link. Check it in Preferences → General.')
  const [linksNon, onLinksNon] = usePref<boolean>('welcome.link_non', true)
  const [face, onFace] = usePref<string>('welcome.face', '')
  const [picked, onPicked] = usePref<string>('welcome.account', '')
  const text = textOf('agent')
  return (
    <StartAgent
      {...shared}
      isGoing={isSaving}
      error={refused ?? null}
      off={off}
      name={text ?? ''}
      onName={write('agent')}
      face={face}
      onFace={onFace}
      picked={picked}
      onPicked={onPicked}
      accounts={accounts}
      hasKey={hasKey}
      linksNon={linksNon}
      onLinksNon={onLinksNon}
      problem={problem}
      nonProblem={typeof non === 'string' ? unchecked : non.problem}
      nonAt={typeof non === 'string' || non.linked || non.problem ? null : non.path}
      onGo={({ name, face, account, linkNon }) => {
        if (!accounts) return
        const { agent } = toSend({ name, strengths: '', face, account, isLimited: false, only: [] }, undefined, accounts)
        const isThere: IsThere = ({ crew }) => crew.some((one) => one.name === agent.name && one.family === agent.family && one.account === account)
        make({ owner: { add_crew: agent } }, isThere, () => {
          if (text !== undefined) putAway('agent', text)
          if (linkNon) link()
          onNext('agent', 'over')
          // Nothing else says how it begins to work, and this screen doesn't come again.
          toast({
            text: `${agent.name} is in the crew, but doesn’t work yet.`,
            note: 'In Crew and accounts, choose “Sign-on instructions” from the agent’s menu. Paste the instructions into a new session.',
            icon: 'crew',
            action: { name: 'Open Crew', onPress: () => { go.to('/crew') } },
            stays: true,
          })
        })
      }}
      onLater={() => {
        forget()
        leaveForLater(store, 'agent')
        onNext('agent', 'over')
      }}
    />
  )
}

/** Keep following the same sign-in if somebody goes on while Terminal is open. */
function Accounts({ step, onNext, ...shared }: Shared & { step: 'accounts' | 'agent' }) {
  const store = useStore()
  const { answer, problem, off, addOff, signingIn, signIn, neverMind, askNow, isAsking } = useLiveAccounts()
  const { answer: companyKeys } = useCompanyKeys()
  const writing = useDrafts('crew')
  const [adding, setAdding] = useState<AiProgram | boolean>(false)
  const [addingKey, setAddingKey] = useState(false)
  const accounts = answer?.accounts
  const hasKey = (companyKeys?.keys ?? []).some(({ state }) => state === 'saved')
  const isKeyWaiting = (companyKeys?.keys ?? []).some(({ state }) => state === 'waiting')
  if (step === 'agent') {
    let left = shared.left
    if (accounts) {
      if (firstAccount(accounts) || hasKey) left = left.filter((id) => id !== 'accounts')
      else if (!firstToTry(accounts) && !left.includes('accounts')) left = [...left, 'accounts']
    }
    return <Agent {...shared} left={left} onNext={onNext} accounts={accounts} hasKey={hasKey} problem={problem} />
  }
  return (
    <>
      <StartAccounts
        found={answer?.found}
        onChoose={(program) => {
          setAdding(program)
        }}
        {...shared}
        accounts={accounts}
        isGoing={false}
        error={problem ?? null}
        off={off}
        addOff={addOff}
        isWriting={isWritingAnAccount(writing.drafts)}
        hasKey={hasKey}
        isKeyWaiting={isKeyWaiting}
        signingIn={signingIn}
        onAskAgain={askNow}
        isAsking={isAsking}
        onSignIn={signIn}
        onNeverMind={neverMind}
        onAdd={() => { setAdding(true) }}
        onUseKey={() => { setAddingKey(true) }}
        onGo={() => { onNext('accounts', 'agent') }}
        onLater={() => {
          leaveForLater(store, 'accounts')
          onNext('accounts', 'agent')
        }}
      />
      {adding && <Adding isSettingUp startWith={typeof adding === 'string' ? adding : undefined} found={answer?.found} accounts={accounts ?? []} usual={answer?.usual ?? []} writing={writing} off={off} onClose={() => { setAdding(false) }} onAdded={signIn} />}
      {addingKey && <LiveAddKeyDialog resumes data={companyKeys} onClose={() => { setAddingKey(false) }} />}
    </>
  )
}
