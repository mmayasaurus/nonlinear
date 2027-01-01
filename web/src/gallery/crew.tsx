import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { draftAfter, type Draft, type Drafting, type Sending } from '../parts/drafts.ts'
import type { ReturnTo } from '../parts/hanging.ts'
import { LinksProvider } from '../parts/link.tsx'
import { useThrowAway } from '../parts/thrown-away.ts'
import { toast, Toasts } from '../parts/toast.tsx'
import { AccountAdd } from '../screens/crew/account-add.tsx'
import { accountDraft } from '../screens/crew/account-draft.ts'
import { AccountRemove } from '../screens/crew/account-remove.tsx'
import { AccountRename } from '../screens/crew/account-rename.tsx'
import { AccountsPage } from '../screens/crew/accounts-page.tsx'
import { AgentForm, type AgentFormProps, type ChangedMeanwhile } from '../screens/crew/agent-form.tsx'
import { AgentRetire } from '../screens/crew/agent-retire.tsx'
import { AgentSignOn } from '../screens/crew/agent-sign-on.tsx'
import { SampleCrewContext } from './crew-context.tsx'
import { agentLine, lineOrNext } from '../screens/crew/crew-page.tsx'
import { WhoIsThere } from '../screens/crew/who-is-there.tsx'
import { HooksChange } from '../screens/crew/hooks-change.tsx'
import { HooksPage } from '../screens/crew/hooks-page.tsx'
import type { CrewLinks, HookAnswer } from '../screens/crew/types.ts'
import { WorkStrip } from '../screens/crew/work-strip.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import type { AccountView } from '../wire/AccountView.ts'
import type { CrewMember } from '../wire/CrewMember.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { HookDoes } from '../wire/HookDoes.ts'
import type { HookPlace } from '../wire/HookPlace.ts'
import type { RetiredView } from '../wire/RetiredView.ts'
import { programIds, programs } from '../screens/crew/words.ts'
import { accounts as allAccounts, hookPlaces, isRetired, linesOf, longMembers, manyIssues, members as allMembers, onlyFirst, retired as allRetired, saidOf, trashedTeams, wereThere } from './crew-samples.ts'
import './crew.css'

const links: CrewLinks = {
  issue: (id) => `#issue/${id}`,
  pull: ({ number }) => `https://example.com/pull/${String(number)}`,
  agent: (id) => `#crew/${String(id)}`,
  questions: ({ name }) => `#waiting/${name}`,
  accounts: '#accounts',
}
const asked = new URLSearchParams(window.location.search)
const say = (text: string) => { toast({ text }) }

/** What the page was asked to do, as a test reads it: `window.did`. */
function did(what: string, given?: unknown) {
  const there = window as unknown as { did?: unknown[] }
  there.did = [...(there.did ?? []), given === undefined ? what : [what, given]]
}

/** What the made-up server can say to one thing that was sent. */
interface Answers {
  yes: () => void
  no: (why: string) => void
  /** It found another value there than the one that the form began with, and changed nothing. */
  other?: ((there: string) => void) | undefined
}
const waiting: Answers[] = []

/** A server that isn't there. It says yes at once. With `&wait=1` it says nothing until it is
    told to, to what was sent first: `gallery-answer` without words is a yes, and with words
    those are its no. `gallery-changed` is the value that it found instead. It answers also if
    whoever asked has gone meanwhile. */
function ask(answers: Answers) {
  if (asked.has('wait')) waiting.push(answers)
  else answers.yes()
}
window.addEventListener('gallery-answer', (event) => {
  const no = (event as CustomEvent<string | null>).detail ?? ''
  const one = waiting.shift()
  if (no === '') one?.yes()
  else one?.no(no)
})
window.addEventListener('gallery-changed', (event) => {
  waiting.shift()?.other?.((event as CustomEvent<string>).detail)
})

/** How far the one thing has come that a small window sends. */
function useMadeUp() {
  const [state, setState] = useState<Sending>({ isSaving: false, refused: undefined })
  const drop = () => { setState({ isSaving: false, refused: undefined }) }
  return {
    ...state,
    /** Forgets the last no, when the window looks again for example. */
    drop,
    send: (then: () => void, onOther?: (there: string) => void) => {
      setState({ isSaving: true, refused: undefined })
      ask({
        yes: () => { drop(); then() },
        no: (refused) => { setState({ isSaving: false, refused }) },
        other: onOther && ((there) => { drop(); onOther(there) }),
      })
    },
  }
}

/** Every small window has a server of its own, and it goes when the window goes. So the no to
    one thing never stands in the window about another. */
function OwnServer({ children }: { children: (server: ReturnType<typeof useMadeUp>) => ReactNode }) {
  return children(useMadeUp())
}

/** Everything was stopped, and these two were opened by hand. */
const askedToStop = asked.has('stopping') ? [1, 2] : []

/** Drafts as the store of the window keeps them, for as long as the page is open. */
function useMadeUpDrafts(): Drafting {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const keep = (name: string, to: (now: Draft | undefined) => Draft | null) => {
    setDrafts((now) => {
      const next = to(now[name])
      return { ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)), ...(next && { [name]: next }) }
    })
  }
  return {
    drafts,
    write: (name, text, from = '') => { keep(name, (now) => ({ from: now?.from ?? from, text })) },
    putAway: (name, sent, saved) => { keep(name, (now) => draftAfter(now, sent, saved)) },
    throwAway: (name) => { keep(name, () => null) },
  }
}

/** "Crew and accounts" with made-up agents: `gallery.html?only=crew#crew/1`, `#accounts`,
    `#hooks`, and `#strips` for the strip alone. More of what can be so: `&paid=1` (Codex runs
    on a paid key), `&paidfirst=1` (and stands first), `&noplan=1` (no account has a plan),
    `&unknown=1` (Codex doesn't say), `&missing=1` (Antigravity isn't on this Mac),
    `&lost=1` (the account of agent-g isn't known), `&many=1` (two agents own 80 issues each),
    `&trashed=1` (teams of two agents are in the trash), `&retired=1`, `&stopping=1` (two were asked to stop), `&off=1`, `&empty=1`, `&long=1`, `&asking=1`, `&trouble=1`, `&looking=1`,
    `&oldsign=1`, `&old=1` (hooks of another Nonlinear), `&first=1` (as the list has it: only what each agent does now), `&moves=1`, `&wait=1` for a server that takes its time, and `&careless=1` for a
    page that doesn't drop the last answer when its window closes or sends again. `gallery-off` is the moment in which
    Nonlinear stops answering. What the page was asked to do is in `window.did`. And `&theme=sheep&mode=dark`, as in the gallery. */
export function CrewScreens() {
  const [place, setPlace] = useState(() => window.location.hash.slice(1))
  const mode = asked.get('mode')
  useLook({
    theme: asked.get('theme') ?? usualLook.theme,
    mode: mode === 'light' || mode === 'dark' ? mode : 'mac',
    font: asked.get('font') ?? usualLook.font,
  })
  useEffect(() => {
    const onGo = () => { setPlace(window.location.hash.slice(1)) }
    window.addEventListener('hashchange', onGo)
    return () => { window.removeEventListener('hashchange', onGo) }
  }, [])
  return (
    <LinksProvider openLink={(address) => { say(`This would open ${address}`) }} issue={() => undefined}>
      {place === 'strips' ? <Strips /> : <Window place={place} />}
      <Toasts />
    </LinksProvider>
  )
}

/** The strip by itself, as it also stands beside a chat. */
function Strips() {
  return (
    <main className="crew-strips" tabIndex={-1}>
      <h1 className="unseen">What four agents are working on</h1>
      {['agent-a', 'agent-b', 'agent-c', 'agent-h'].map((name) => {
        const member = allMembers.find(({ crew }) => crew.name === name)
        return member && (
          <div key={name}>
            <WorkStrip member={member} links={links} saidOf={saidOf} onClose={() => { say('Closed') }} />
          </div>
        )
      })}
    </main>
  )
}

interface SignOn {
  what: 'sign-on'
  crew: CrewView
  isNew?: boolean
  returnTo?: ReturnTo
}
type Open =
  | { what: 'form'; crew?: CrewView; before?: SignOn }
  | SignOn
  | { what: 'retire'; crew: CrewView; returnTo: ReturnTo }

/** Somebody who hasn't done anything yet. */
const fresh = (crew: CrewView): CrewMember => ({
  crew: { ...crew, on_shift: false }, working: false, last_heard: null,
  work: { has: [], checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: 0, held_by: [] },
})
/** Everybody who ever was in the crew, by number, because of a retired one the server says less. */
const known = new Map(wereThere.map((one) => [one.id, one]))
const retiredNow = (crew: CrewView): RetiredView => {
  known.set(crew.id, crew)
  return isRetired(crew, Date.now(), 2)
}
const backAgain = ({ id }: RetiredView) => {
  const one = known.get(id)
  return one ? [fresh(one)] : []
}

const NOT_NOW = 'Unavailable while Nonlinear isn’t responding'

/** Whether Nonlinear answers. `gallery-off` is the moment in which it stops. */
function useOff(): string | undefined {
  const [isOff, setOff] = useState(asked.has('off'))
  useEffect(() => {
    const onOff = () => { flushSync(() => { setOff(true) }) }
    window.addEventListener('gallery-off', onOff)
    return () => { window.removeEventListener('gallery-off', onOff) }
  }, [])
  return isOff ? NOT_NOW : undefined
}

function madeUpAccounts(): AccountView[] {
  const all = allAccounts.map((one): AccountView => {
    if (one.program === 'codex' && (asked.has('paid') || asked.has('paidfirst') || asked.has('noplan'))) return { ...one, signed_in: 'paid_key' }
    if (one.program === 'codex' && asked.has('unknown')) return { ...one, signed_in: { unknown: 'Codex didn’t answer within 10 seconds.' } }
    if (one.program === 'antigravity' && asked.has('missing')) return { ...one, installed: false }
    if (one.label === 'Claude, account 2' && asked.has('held')) {
      return {
        ...one,
        at_work: [{ id: 7, name: 'agent-g', on_shift: true }],
        held: 'agent-g is still at work on it. You can remove it when they have finished.',
      }
    }
    // The program can call a key from a plan a paid key. It still costs nothing more.
    if (one.own_key && asked.has('paid')) return { ...one, signed_in: 'paid_key' }
    if (asked.has('noplan')) return { ...one, signed_in: 'no', own_key: false }
    return one
  })
  const kept = asked.has('lost') ? all.filter(({ label }) => label !== 'Claude, account 2') : all
  return asked.has('paidfirst') ? [...kept.filter((one) => one.program === 'codex'), ...kept.filter((one) => one.program !== 'codex')] : kept
}

function Window({ place }: { place: string }) {
  const off = useOff()
  const [isLinked, setLinked] = useState(!asked.has('no-link'))
  const link = { non: { path: '~/.local/bin/non', linked: isLinked, problem: null, ...(!isLinked && { command: '/Applications/Nonlinear.app/Contents/MacOS/non' }) }, failure: undefined, isLinking: false, onLink: () => { setLinked(true) } }
  const [crew, setCrew] = useState(() => {
    const base = asked.has('empty') ? [] : asked.has('long') ? longMembers : asked.has('first') ? onlyFirst(allMembers) : asked.has('many') ? manyIssues(allMembers) : asked.has('trashed') ? trashedTeams(allMembers) : allMembers
    const members = asked.has('noaccount')
      ? base.map((one) => (one.crew.name === 'agent-h' ? { ...one, crew: { ...one.crew, account: null } } : one))
      : base
    return { members, retired: asked.has('retired') ? allRetired : [] }
  })
  const [accounts, setAccounts] = useState<AccountView[]>(madeUpAccounts)
  const [open, setOpen] = useState<Open | null>(null)
  const [changed, setChanged] = useState<ChangedMeanwhile>()
  const writing = useMadeUpDrafts()
  const drop = useThrowAway({ ...writing, between: () => ' ' })
  useEffect(() => {
    const listening = new AbortController()
    const on = (name: string, then: (detail: string) => void) => {
      window.addEventListener(name, (event) => { then((event as CustomEvent<string>).detail) }, listening)
    }
    // As when agents go on working while somebody looks: the first issue goes to the second agent.
    on('gallery-pass', () => {
      setCrew(({ members: [one, two, ...others], retired }) => {
        if (!one || !two) return { members: [], retired }
        const [gives, ...keeps] = one.work.has
        const has = gives ? [{ ...gives, status_kind: 'review', flags: ['stuck' as const] }, ...two.work.has] : two.work.has
        return {
          members: [
            { ...one, work: { ...one.work, has: keeps } },
            { ...two, work: { ...two.work, has } }, ...others,
          ],
          retired,
        }
      })
    })
    // Everything that an agent works on goes to review, and stays its own.
    on('gallery-review', (name) => {
      setCrew(({ members, retired }) => ({
        members: members.map((one) => one.crew.name !== name ? one : {
          ...one, work: { ...one.work, has: one.work.has.map((issue) => ({ ...issue, status_kind: 'review' })) },
        }),
        retired,
      }))
    })
    // Somebody else gives an agent other strengths, or retires it, or brings it back.
    on('gallery-strengths', (name) => {
      setCrew(({ members, retired }) => ({
        members: members.map((one) => (one.crew.name === name ? { ...one, crew: { ...one.crew, strengths: 'Whatever comes' } } : one)),
        retired,
      }))
    })
    on('gallery-retires', (name) => {
      setCrew(({ members, retired }) => ({
        members: members.filter((one) => one.crew.name !== name),
        retired: [...members.filter((one) => one.crew.name === name).map((one) => retiredNow(one.crew)), ...retired],
      }))
    })
    on('gallery-comes-back', (name) => {
      setCrew(({ members, retired }) => ({
        members: [...members, ...retired.filter((one) => one.name === name).flatMap(backAgain)],
        retired: retired.filter((one) => one.name !== name),
      }))
    })
    // An agent arrives in the crew, as the store says it by itself.
    on('gallery-joins', (name) => {
      setCrew(({ members, retired }) => ({
        members: [...members, fresh({ id: 200 + members.length, name, family: 'Claude', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: false })],
        retired,
      }))
    })
    return () => { listening.abort() }
  }, [])
  /** An answer is over when its window closes, or sends again. */
  const dropChanged = () => { if (!asked.has('careless')) setChanged(undefined) }
  const [page, id] = place.split('/')
  // As in the window: whoever goes to another page leaves the small windows of this one.
  const [shownPage, setShownPage] = useState(page)
  if (shownPage !== page) {
    setShownPage(page)
    setOpen(null)
    dropChanged()
  }
  // Only this window. A yes may come when it is gone, and another one is open.
  const close = () => {
    setOpen((now) => (now === open ? (open?.what === 'form' && open.before) || null : now))
    dropChanged()
  }
  const of = (one: CrewView) => crew.members.find((member) => member.crew.id === one.id)
  const chosen = page === 'crew' ? crew.members.find((one) => String(one.crew.id) === id) : undefined
  // Each line has its own: a no to one agent never stands at another.
  const [bringingBack, setBringingBack] = useState<Record<number, Sending>>({})
  const back = (gone: RetiredView) => {
    const isNow = (sending: Sending) => { setBringingBack((now) => ({ ...now, [gone.id]: sending })) }
    did('bring back', gone.name)
    isNow({ isSaving: true, refused: undefined })
    ask({
      yes: () => {
        isNow({ isSaving: false, refused: undefined })
        setCrew(({ members, retired }) => ({
          members: [...members, ...backAgain(gone)],
          retired: retired.filter((one) => one.id !== gone.id),
        }))
      },
      no: (refused) => { isNow({ isSaving: false, refused }) },
    })
  }
  const retire = (gone: CrewView) => {
    setCrew(({ members, retired }) => ({
      members: members.filter((one) => one.crew.id !== gone.id),
      retired: [retiredNow(gone), ...retired],
    }))
    close()
  }
  if (page === 'hooks') return <Frame><Hooks off={off} /></Frame>
  if (page === 'accounts') {
    return (
      <Frame>
        <Accounts
          accounts={accounts}
          setAccounts={setAccounts}
          crew={crew.members.map((one) => one.crew)}
          onCrewAccount={(change) => {
            setCrew(({ members, retired }) => ({
              members: members.map((one) => {
                const next = change(one.crew)
                return next === undefined ? one : { ...one, crew: { ...one.crew, account: next } }
              }),
              retired,
            }))
          }}
          writing={writing}
          off={off}
        />
      </Frame>
    )
  }
  const form = {
    crew: crew.members.map((one) => one.crew),
    retired: crew.retired,
    accounts,
    teams: [{ prefix: 'TST', name: 'Testing' }, { prefix: 'WEB', name: 'Website' }],
    accountsHref: links.accounts,
    writing,
    drop,
    off,
    onClose: close,
  }
  return (
    <Frame>
        <WhoIsThere
          contextSettings={<SampleCrewContext />}
          {...crew}
          onMove={(agents, target, done) => {
            setCrew(({ members, retired }) => ({
              retired,
              members: members.map((one) => agents.some(({ id }) => id === one.crew.id)
                ? { ...one, crew: { ...one.crew, account: target.label, family: target.family } }
                : one),
            }))
            done()
          }}
          accounts={accounts}
          links={links}
          off={off}
          writing={writing}
          drop={drop}
          chosen={chosen?.crew.id ?? null}
          askedToStop={askedToStop}
          beside={chosen && (
            <WorkStrip member={chosen} links={links} saidOf={saidOf} isAskedToStop={askedToStop.includes(chosen.crew.id)} onClose={() => { window.location.hash = 'crew' }} />
          )}
          onAdd={() => { setOpen({ what: 'form' }) }}
          onChange={(one) => { setOpen({ what: 'form', crew: one }) }}
          onShowSignOn={(one) => { setOpen({ what: 'sign-on', crew: one }) }}
          onRetire={(one) => { setOpen({ what: 'retire', crew: one, returnTo: lineOrNext(one.id) }) }}
          onBringBack={back}
          bringingBack={bringingBack}
          folders={{ ask: true, folders: 5, waiting: 1, href: '/gallery.html?only=CrewFolders' }}
        />
        {open?.what === 'form' && !open.crew && (
          <OwnServer key="new">
            {({ isSaving, refused, send }) => (
              <AgentForm
                {...form}
                isSaving={isSaving}
                refused={refused}
                onAdd={({ account_label: account, ...agent }, then) => {
                  did('add', { ...agent, account })
                  send(() => {
                    const saved = { ...agent, account, id: 100 + crew.members.length, teams_in_trash: [], on_shift: false }
                    setCrew(({ members, retired }) => ({ members: [...members, fresh(saved)], retired }))
                    then()
                    // Asked at that moment: the new agent has its line by then.
                    const next: Open = { what: 'sign-on', crew: saved, isNew: true, returnTo: () => agentLine(saved.id) }
                    setOpen((now) => (now === open ? next : now))
                  })
                }}
              />
            )}
          </OwnServer>
        )}
        {open?.what === 'form' && open.crew && (
          <Changing
            key={open.crew.id}
            {...form}
            was={of(open.crew)?.crew ?? open.crew}
            changed={changed}
            onSend={dropChanged}
            onChanged={setChanged}
            onSaved={(id, to) => {
              setCrew(({ members, retired }) => ({
                members: members.map((one) => (one.crew.id === id ? { ...one, crew: { ...one.crew, ...to } } : one)),
                retired,
              }))
              setChanged(undefined)
              close()
            }}
          />
        )}
        {open?.what === 'sign-on' && (
          <AgentSignOn
            link={link}
            crew={of(open.crew)?.crew ?? open.crew}
            accounts={accounts}
            accountsHref={links.accounts}
            isNew={open.isNew ?? false}
            onChooseAccount={() => { setOpen({ what: 'form', crew: of(open.crew)?.crew ?? open.crew, before: { returnTo: () => agentLine(open.crew.id), ...open } }) }}
            off={off}
            onClose={close}
            {...(open.returnTo && { returnTo: open.returnTo })}
          />
        )}
        {open?.what === 'retire' && (
          <OwnServer key={open.crew.id}>
            {({ isSaving, refused, send }) => (
              <AgentRetire
                crew={open.crew}
                work={of(open.crew)?.work ?? fresh(open.crew).work}
                off={off}
                isSaving={isSaving}
                refused={refused}
                onRetire={(seen) => {
                  did('retire', { name: open.crew.name, seen })
                  send(() => { retire(open.crew) })
                }}
                onClose={close}
                returnTo={open.returnTo}
              />
            )}
          </OwnServer>
        )}
    </Frame>
  )
}

/** The number of the last answer that found another value. */
let lastAnswer = 0

type ChangingProps = Omit<AgentFormProps, 'was' | 'onAdd' | 'onChange'> & {
  was: CrewView
  /** The page keeps this answer: it can come when this window is closed. */
  onChanged: (changed: ChangedMeanwhile) => void
  onSend: () => void
  onSaved: (id: number, to: Partial<CrewView>) => void
}

function Changing({ was, onSend, onChanged, onSaved, ...form }: ChangingProps) {
  const { isSaving, refused, send } = useMadeUp()
  return (
    <AgentForm
      {...form}
      was={was}
      isSaving={isSaving}
      refused={refused}
      onChange={(changes, then) => {
        did('change', changes)
        onSend()
        send(
          () => {
            then()
            onSaved(was.id, Object.fromEntries(changes.map(({ field, to }) => [field, to])))
          },
          // It says which agent it is about, and each answer has a number of its own.
          (there) => { onChanged({ agent: was.id, answer: ++lastAnswer, field: 'strengths', there }) },
        )
      }}
    />
  )
}

/** A place as in the window, with room for the sidebar at the left. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="crew-window">
      <main tabIndex={-1}>{children}</main>
    </div>
  )
}

interface AccountsProps {
  accounts: AccountView[]
  setAccounts: (change: (now: AccountView[]) => AccountView[]) => void
  crew: CrewView[]
  onCrewAccount: (change: (one: CrewView) => string | null | undefined) => void
  writing: Drafting
  off: string | undefined
}

/** Nothing is started here. `gallery-signed-in` is what a program says later, and
    `gallery-says` what it says instead: `Codex=missing`, `Codex=unknown`. */
function Accounts({ accounts, setAccounts, crew, onCrewAccount, writing, off }: AccountsProps) {
  const [signingIn, setSigningIn] = useState<string[]>(asked.has('asking') ? ['Gemini, in Antigravity'] : [])
  const [open, setOpen] = useState<'add' | { what: 'rename' | 'remove'; account: AccountView } | null>(null)
  const [askedAt, setAskedAt] = useState(() => Date.now())
  useEffect(() => {
    const onSignedIn = (event: Event) => {
      const { detail } = event as CustomEvent<string>
      setAccounts((now) => now.map((one) => (one.label === detail ? { ...one, signed_in: 'plan' } : one)))
      setSigningIn((now) => now.filter((label) => label !== detail))
    }
    const onSays = (event: Event) => {
      const [label, what] = (event as CustomEvent<string>).detail.split('=')
      setAccounts((now) => now.map((one) => {
        if (one.label !== label) return one
        return what === 'missing' ? { ...one, installed: false } : { ...one, signed_in: { unknown: `${label} didn’t answer within 10 seconds.` } }
      }))
    }
    window.addEventListener('gallery-signed-in', onSignedIn)
    window.addEventListener('gallery-says', onSays)
    return () => {
      window.removeEventListener('gallery-signed-in', onSignedIn)
      window.removeEventListener('gallery-says', onSays)
    }
  }, [setAccounts])
  const usual = programIds.map((program) => ({
    program, is_listed: accounts.some((one) => one.program === program && one.id === null), label: programs[program].name,
  }))
  const same = (a: AccountView, b: AccountView) => a.program === b.program && a.id === b.id
  const target = open && typeof open === 'object' ? accounts.find((one) => same(one, open.account)) : undefined
  return (
    <>
      <AccountsPage
        accounts={accounts}
        crew={crew}
        signingIn={signingIn}
        writing={writing}
        askedAt={askedAt}
        off={off}
        onAdd={() => { setOpen('add') }}
        onSignIn={({ label }) => {
          did('sign in', label)
          setSigningIn((now) => [...new Set([...now, label])])
        }}
        onNeverMind={({ label }) => { setSigningIn((now) => now.filter((one) => one !== label)) }}
        onAskAgain={() => {
          did('ask again')
          setAskedAt(Date.now())
        }}
        onRename={(account) => { setOpen({ what: 'rename', account }) }}
        onRemove={(account) => { setOpen({ what: 'remove', account }) }}
      />
      {open === 'add' && (
        <OwnServer>
          {({ isSaving, refused, send }) => (
            <AccountAdd
              accounts={accounts}
              usual={usual}
              writing={writing}
              off={off}
              isSaving={isSaving}
              refused={refused}
              onAdd={({ label, program, own_key, usual: isUsual }, then) => {
                did('add an account', { label, program, own_key })
                send(() => {
                  const family = own_key ? 'GLM' : programs[program].family
                  const guide = own_key ? programs[program].glm_guide : null
                  const added: AccountView = {
                    id: isUsual ? null : 100 + accounts.length, version: null, label, program, own_key, family, signed_in: isUsual ? 'plan' : 'no', installed: true, own_folder: !isUsual, guide,
                    at_work: [], held: null, sign_out_warning: null,
                  }
                  setAccounts((now) => [...now, added])
                  if (!own_key && !isUsual && programs[program].sign_in) setSigningIn((now) => [...now, label])
                  then()
                  setOpen(null)
                })
              }}
              onClose={() => { setOpen(null) }}
            />
          )}
        </OwnServer>
      )}
      {open && typeof open === 'object' && open.what === 'rename' && target && (
        <OwnServer key={`${target.program}:${String(target.id)}`}>
          {({ isSaving, refused, send }) => (
            <AccountRename
              account={target}
              accounts={accounts}
              writing={writing}
              isSaving={isSaving}
              off={off}
              refused={refused}
              onRename={(label, then) => {
                const before = target.label
                did('rename an account', { from: before, to: label })
                send(() => {
                  setAccounts((now) => now.map((one) => (same(one, target) ? { ...one, label } : one)))
                  onCrewAccount((one) => (one.account === before ? label : undefined))
                  then()
                  setOpen(null)
                  toast({
                    text: `Renamed “${before}” to “${label}”.`,
                    action: {
                      name: 'Undo',
                      icon: 'undo',
                      onPress: () => {
                        setAccounts((now) => now.map((one) => (same(one, target) ? { ...one, label: before } : one)))
                        onCrewAccount((one) => (one.account === label ? before : undefined))
                      },
                    },
                  })
                })
              }}
              onClose={() => { setOpen(null) }}
            />
          )}
        </OwnServer>
      )}
      {open && typeof open === 'object' && open.what === 'remove' && target && (
        <OwnServer key={`${target.program}:${String(target.id)}`}>
          {({ isSaving, refused, send, drop }) => (
            <AccountRemove
              account={target}
              accounts={accounts}
              users={crew.filter((one) => one.account === target.label)}
              isSaving={isSaving}
              off={off}
              refused={refused}
              onChanged={drop}
              onRemove={(moves) => {
                did('remove an account', { label: target.label, moves })
                send(() => {
                  const dest = new Map(moves.map(({ crew: id, account: to }) => [
                    id,
                    accounts.find((one) => one.program === to.program && one.id === to.id)?.label ?? null,
                  ]))
                  setAccounts((now) => now.filter((one) => !same(one, target)))
                  writing.throwAway(accountDraft(target))
                  onCrewAccount((one) => (dest.has(one.id) ? dest.get(one.id) : undefined))
                  setOpen(null)
                  toast({ text: `“${target.label}” is out of Nonlinear.`, note: target.own_folder ? 'Its folder is in the Mac’s Trash.' : undefined })
                })
              }}
              onClose={() => { setOpen(null) }}
            />
          )}
        </OwnServer>
      )}
    </>
  )
}

const DAYS = 24 * 3_600_000

/** The server's answer about a place, and what it was asked for. It says itself which file it
    means: `codex@~/x.json`. */
function linesFor(about: string, does: HookDoes): HookAnswer | null {
  const [id = '', file] = about.split('@')
  const place = hookPlaces.find((one) => one.id === id)
  return place
    ? { place: id, does, change: { file: file ?? place.file, lines: linesOf(place), moves: does === 'take_away' && asked.has('moves') ? 2 : 0, seen: `${id} as it was looked at` } }
    : null
}

/** `gallery-lines` is the server's answer about a place, by its `id`, and with `@` the file that
    it means. It answers what was asked last, or with `add` or `take_away` before it that. With
    `&looking=1` none comes by itself. */
function Hooks({ off }: { off: string | undefined }) {
  const [places, setPlaces] = useState<HookPlace[]>(() => hookPlaces.map((one) => {
    if (asked.has('trouble') && one.id === 'glm') return { ...one, trouble: 'It isn’t valid JSON: a comma is missing in line 12.' }
    // In the one all are old, and in the other there are old ones beside the right ones.
    if (asked.has('old') && (one.id === 'codex' || one.id === 'glm')) return { ...one, outdated: true }
    if (asked.has('oldsign') && one.id === 'claude-2') return { ...one, last_sign: Date.now() - 21 * DAYS }
    return one
  }))
  const [open, setOpen] = useState<{ does: HookDoes; place: HookPlace } | null>(null)
  const [answer, setAnswer] = useState<HookAnswer | null>(null)
  const lastAsked = useRef<HookDoes>('add')
  useEffect(() => {
    const onLines = (event: Event) => {
      const [, does = lastAsked.current, about = ''] = /^(?:(add|take_away) )?(.*)$/.exec((event as CustomEvent<string>).detail) ?? []
      setAnswer(linesFor(about, does === 'add' ? 'add' : 'take_away'))
    }
    window.addEventListener('gallery-lines', onLines)
    return () => { window.removeEventListener('gallery-lines', onLines) }
  }, [])
  const ask = (does: HookDoes, place: HookPlace) => {
    setOpen({ does, place })
    lastAsked.current = does
    // What was asked before may still be there, or on its way. Each answer says what it is
    // for, so the question doesn't take one for another.
    if (!asked.has('looking')) setAnswer(linesFor(place.id, does))
  }
  const close = () => { setOpen(null) }
  return (
    <>
      <HooksPage
        places={places}
        off={off}
        onAdd={(place) => { ask('add', place) }}
        onTakeAway={(place) => { ask('take_away', place) }}
        onLookAgain={({ id }) => {
          did('look again', id)
          setPlaces((now) => now.map((one) => (one.id === id ? { ...one, trouble: null } : one)))
        }}
      />
      {open && (
        <OwnServer key={open.place.id}>
          {({ isSaving, refused, send, drop }) => (
            <HooksChange
              {...open}
              answer={answer}
              off={off}
              isSaving={isSaving}
              refused={refused}
              onYes={(place, given) => {
                did(open.does, { place: place.id, file: given.file, lines: given.lines, seen: given.seen })
                send(() => {
                  const added = open.does === 'add'
                  // Only the place that the yes was about.
                  setPlaces((now) => now.map((one) => (one.id === place.id ? { ...one, added, outdated: false, last_sign: null } : one)))
                  close()
                })
              }}
              onLookAgain={() => {
                did('look at the settings again', open.place.id)
                // The last no was about the lines as they were.
                drop()
                setAnswer(linesFor(open.place.id, open.does))
              }}
              onClose={close}
            />
          )}
        </OwnServer>
      )}
    </>
  )
}
