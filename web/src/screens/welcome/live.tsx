import { useEffect, useRef, useState } from 'react'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import { useOwnersName } from '../preferences/owners-name.ts'
import { useGo } from '../shell/router.tsx'
import { useHowFar, type HowFar } from './how-far.ts'
import { StartAgent, StartBackup, StartTeam, StartYou, type FoundProgram } from './welcome.tsx'

// The first start, with what the store has. What is written in a step is a draft, and which step
// is open is kept too. So whoever closes the window in the middle goes on right there.

/** The drafts of the steps are kept under this. The owner's name has its own, the one that
    Preferences shows too. */
const ABOUT = 'welcome'

export function Welcome() {
  const go = useGo()
  const [howFar, setHowFar] = useHowFar()
  const isOver = howFar === 'over'
  useEffect(() => {
    if (isOver) go.to('/', { instead: true })
  }, [isOver, go])
  switch (howFar) {
    case 'over':
      return null
    case 'team':
      return <Team onNext={setHowFar} />
    case 'backup':
      return <Backup onNext={setHowFar} />
    case 'agent':
      return <Agent onNext={setHowFar} />
    default:
      return <You onNext={setHowFar} />
  }
}

interface NextProps {
  /** Goes on with this step. It is called once the server has what was asked, also if the window
      shows something else by then. */
  onNext: (to: HowFar) => void
}

function You({ onNext }: NextProps) {
  const name = useOwnersName(true)
  const off = useNotNow()
  return (
    <StartYou
      isGoing={name.isSaving}
      error={name.refused?.name === name.writing.value.trim() ? name.refused.why : null}
      off={off}
      name={name.writing.value}
      onName={name.writing.onChange}
      onGo={() => {
        name.save(() => {
          onNext('team')
        })
      }}
    />
  )
}

/** What a step sends. A no goes away with the next letter that is written there. */
function useStep() {
  const sending = useSend()
  const { drafts, write, putAway } = useDrafts(ABOUT)
  return {
    ...sending,
    putAway,
    textOf: (name: string) => drafts[name]?.text,
    write: (name: string) => (text: string) => {
      if (sending.refused !== undefined) sending.forget()
      write(name, text)
    },
  }
}

function Team({ onNext }: NextProps) {
  const { send, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  const [name, prefix] = [textOf('team'), textOf('prefix')]
  return (
    <StartTeam
      isGoing={isSaving}
      error={refused ?? null}
      off={off}
      name={name ?? ''}
      onName={write('team')}
      prefix={prefix ?? null}
      onPrefix={write('prefix')}
      onGo={(team) => {
        send({ owner: { add_team: team } }, () => {
          if (name !== undefined) putAway('team', name)
          if (prefix !== undefined) putAway('prefix', prefix)
          onNext('backup')
        })
      }}
      onLater={() => {
        forget()
        onNext('backup')
      }}
    />
  )
}

function Backup({ onNext }: NextProps) {
  const store = useStore()
  const { send, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  const path = textOf('folder')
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
      isGoing={isSaving}
      error={refused ?? problem}
      off={off}
      // Nobody can say yet where iCloud Drive is, nor on which disk a folder is.
      cloud={null}
      folder={path === undefined ? null : { path, isSameDisk: false }}
      onChooseFolder={onChooseFolder}
      onGo={(where) => {
        if (!('folder' in where)) return
        send({ owner: { set_second_backup_folder: { folder: where.folder } } }, () => {
          putAway('folder', where.folder)
          onNext('agent')
        })
      }}
      onLater={() => {
        forget()
        onNext('agent')
      }}
    />
  )
}

/** Those that work without anything more first, and one that costs money for each request
    only before those that aren't there. */
const order: readonly FoundProgram['state'][] = ['plan', 'unknown', 'signed_out', 'paid_key', 'missing']

/** How a program is, by its usual sign-in. What nobody can tell is never called a plan.
    `looks`: this Nonlinear looks for the programs on this Mac. A test copy doesn't, and what it
    didn't find may be there all the same. Then the server's own sentence says so. */
function found({ program, label, installed, signed_in: signedIn }: AccountView, looks: boolean): FoundProgram {
  const as = (state: FoundProgram['state'], why?: string): FoundProgram => ({ id: program, name: label, state, ...(why !== undefined && { why }) })
  if (!installed && looks) return as('missing')
  if (typeof signedIn === 'object') return as('unknown', signedIn.unknown)
  return as(signedIn === 'no' ? 'signed_out' : signedIn)
}

function Agent({ onNext }: NextProps) {
  const { send, isSaving, refused, forget, textOf, write, putAway } = useStep()
  const off = useNotNow()
  // That asks the programs themselves, so it can take a few seconds.
  const { answer } = useAnswer({ window: 'accounts' }, { parts: ['crew'] })
  const accounts = (answer?.accounts ?? []).filter(({ id }) => id === null)
  const looks = useBasics().copy === 'everyday'
  const programs = accounts.map((one) => found(one, looks)).sort((one, other) => order.indexOf(one.state) - order.indexOf(other.state))
  const text = textOf('agent')
  return (
    <StartAgent
      isGoing={isSaving}
      error={refused ?? null}
      off={off}
      name={text ?? ''}
      onName={write('agent')}
      programs={programs}
      // Where the command `non` is linked to, no call says yet.
      nonAt={null}
      onGo={({ name, face, program }) => {
        const account = accounts.find((one) => one.program === program)
        if (!account) return
        const agent = { name, family: account.family, portrait: face, strengths: '', account_label: account.label, teams: [] }
        send({ owner: { add_crew: agent } }, () => {
          if (text !== undefined) putAway('agent', text)
          onNext('over')
        })
      }}
      onLater={() => {
        forget()
        onNext('over')
      }}
    />
  )
}
