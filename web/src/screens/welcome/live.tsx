import { useEffect, useRef, useState } from 'react'
import { listed } from '../../parts/listed.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { SharedBasics, Store } from '../../store/store.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { Op } from '../../wire/Op.ts'
import { BACKUPS } from '../backups/second-folder.ts'
import { stateOf } from '../crew/account-state.tsx'
import { toSend } from '../crew/agent-draft.ts'
import { ACCOUNTS, byCrew, useAskedOnReturn } from '../crew/live-asks.ts'
import { useLook } from '../find/look.ts'
import { useNonLink } from '../preferences/non-link.ts'
import { useOwnersName } from '../preferences/owners-name.ts'
import { useGo } from '../shell/router.tsx'
import { goOn, leaveForLater, useHowFar, useLeft, type HowFar } from './how-far.ts'
import { StartAgent, StartBackup, StartTeam, StartYou, type FoundProgram } from './welcome.tsx'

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
        text: 'Something you wrote in the first start wasn’t used.',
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
    case 'agent':
      return <Agent {...around} />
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
          onNext('backup', 'agent')
        })
      }}
      onLater={() => {
        forget()
        leaveForLater(store, 'backup')
        onNext('backup', 'agent')
      }}
    />
  )
}

/** Those that work without anything more first, and one that costs money for each request
    only before those that aren't there. */
const order: readonly FoundProgram['state'][] = ['plan', 'unknown', 'signed_out', 'paid_key', 'missing']

/** What this step calls the states that an account has under "AI accounts". */
const called = { plan: 'plan', own: 'unknown', unknown: 'unknown', out: 'signed_out', paid: 'paid_key', missing: 'missing' } as const satisfies Record<ReturnType<typeof stateOf>['is'], FoundProgram['state']>

/** How a program is, by the account offered here. What nobody can tell is never called a plan.
    `looks`: this Nonlinear looks for the programs on this Mac. A test copy doesn't, and what it
    didn't find may be there all the same. Then the server's own sentence says so. */
function found(account: AccountView, looks: boolean): FoundProgram {
  const { program, label, signed_in: signedIn } = account
  const state = called[stateOf(looks ? account : { ...account, installed: true }).is]
  return { id: program, name: label, state, ...(state === 'unknown' && typeof signedIn === 'object' && { why: signedIn.unknown }) }
}

function Agent({ onNext, ...shared }: Shared) {
  const go = useGo()
  const { make, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  // That asks the programs themselves, so it can take a few seconds.
  const { answer, problem } = useAnswer(ACCOUNTS, byCrew)
  // The usual sign-in of each program, or the first other one if that was taken out of the list.
  const accounts = (answer?.accounts ?? []).filter((one, _, all) => one === (all.find(({ id, program }) => id === null && program === one.program) ?? all.find(({ program }) => program === one.program)))
  const looks = useBasics().copy === 'everyday'
  const { non, unchecked, make: link } = useNonLink('The link wasn’t made. Check it in Preferences, General.')
  const programs = accounts.map((one) => found(one, looks)).sort((one, other) => order.indexOf(one.state) - order.indexOf(other.state))
  const text = textOf('agent')
  return (
    <StartAgent
      {...shared}
      isGoing={isSaving}
      error={refused ?? null}
      off={off}
      name={text ?? ''}
      onName={write('agent')}
      programs={programs}
      whyNone={
        problem !== undefined
          ? `They can’t be looked up now. ${problem}`
          : answer === undefined
            ? 'Looking for the programs…'
            : 'No AI program is on the list of your accounts. Do this later, and add one under Crew and accounts first.'
      }
      nonProblem={typeof non === 'string' ? unchecked : non.problem}
      nonAt={typeof non === 'string' || non.linked || non.problem ? null : non.path}
      onGo={({ name, face, program, linkNon }) => {
        const account = accounts.find((one) => one.program === program)
        if (!account) return
        const { agent } = toSend({ name, strengths: '', face, account: account.label, isLimited: false, only: [] }, undefined, accounts)
        const isThere: IsThere = ({ crew }) => crew.some((one) => one.name === agent.name && one.family === agent.family)
        make({ owner: { add_crew: agent } }, isThere, () => {
          if (text !== undefined) putAway('agent', text)
          if (linkNon) link()
          onNext('agent', 'over')
          // Nothing else says how it begins to work, and this screen doesn't come again.
          toast({
            text: `${agent.name} is in the crew, but doesn’t work yet.`,
            note: 'Its menu under Crew and accounts has “Show how to sign on”: a text to paste into a new session.',
            icon: 'crew',
            action: { name: 'Go there', onPress: () => { go.to('/crew') } },
            stays: true,
          })
        })
      }}
      onLater={() => {
        forget()
        onNext('agent', 'over')
      }}
    />
  )
}
