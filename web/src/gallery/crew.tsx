import { useEffect, useState, type ReactNode } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { AccountAdd } from '../screens/crew/account-add.tsx'
import { AccountsPage } from '../screens/crew/accounts-page.tsx'
import { AgentForm } from '../screens/crew/agent-form.tsx'
import { AgentRetire } from '../screens/crew/agent-retire.tsx'
import { AgentSignOn } from '../screens/crew/agent-sign-on.tsx'
import { CrewPage } from '../screens/crew/crew-page.tsx'
import { HooksChange } from '../screens/crew/hooks-change.tsx'
import { HooksPage } from '../screens/crew/hooks-page.tsx'
import type { Account, CrewLinks, CrewMember, HookPlace } from '../screens/crew/types.ts'
import { WorkStrip } from '../screens/crew/work-strip.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { NewCrew } from '../wire/NewCrew.ts'
import { accounts as allAccounts, hookPlaces, linesOf, longMembers, members as allMembers, pullsOf, retired as allRetired } from './crew-samples.ts'
import './crew.css'

const links: CrewLinks = {
  issue: (id) => `#issue/${id}`,
  agent: (id) => `#crew/${String(id)}`,
  questions: ({ name }) => `#waiting/${name}`,
  crew: '#crew',
  accounts: '#accounts',
  hooks: '#hooks',
}
const asked = new URLSearchParams(window.location.search)
const say = (text: string) => { toast({ text }) }

/** "Crew and accounts" with made-up agents: `gallery.html?only=crew#crew/1`, `#accounts`,
    `#hooks`, and `#strips` for the strip alone. More of what can be so: `&paid=1`,
    `&off=1`, `&empty=1`. And `&theme=sheep&mode=dark`, as in the gallery. */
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
            <WorkStrip member={member} links={links} pulls={pullsOf} onClose={() => { say('Closed') }} />
          </div>
        )
      })}
    </main>
  )
}

type Open = { what: 'form'; crew?: CrewView } | { what: 'sign-on'; crew: CrewView; isNew?: boolean } | { what: 'retire'; crew: CrewView }

/** Somebody who hasn't done anything yet. */
const fresh = (crew: CrewView): CrewMember => ({
  crew, on_shift: false, last_heard: null, work: { has: [], checks: [], owns: [], lately: [], waiting_on_you: 0 },
})

const off = asked.has('off') ? 'Not while Nonlinear doesn’t answer' : undefined

function Window({ place }: { place: string }) {
  const [crew, setCrew] = useState({
    members: asked.has('empty') ? [] : asked.has('long') ? longMembers : allMembers,
    retired: asked.has('retired') ? allRetired : [],
  })
  const [accounts, setAccounts] = useState<Account[]>(() =>
    allAccounts.map((one) => (asked.has('paid') && one.program === 'codex' ? { ...one, signed_in: 'paid_key' } : one)))
  const [open, setOpen] = useState<Open | null>(null)
  // As when agents go on working while somebody looks: the first issue goes to the second agent.
  useEffect(() => {
    const onPass = () => {
      setCrew(({ members: [one, two, ...others], retired }) => {
        if (!one || !two) return { members: [], retired }
        const [gives, ...keeps] = one.work.has
        const has = gives ? [{ ...gives, status_kind: 'review', flags: ['stuck' as const] }, ...two.work.has] : two.work.has
        return { members: [{ ...one, work: { ...one.work, has: keeps } }, { ...two, work: { ...two.work, has } }, ...others], retired }
      })
    }
    window.addEventListener('gallery-pass', onPass)
    return () => { window.removeEventListener('gallery-pass', onPass) }
  }, [])
  const close = () => { setOpen(null) }
  const of = (one: CrewView) => crew.members.find((member) => member.crew.id === one.id)
  const [page, id] = place.split('/')
  const chosen = page === 'crew' ? crew.members.find((one) => String(one.crew.id) === id) : undefined
  const back = (gone: CrewView) => {
    setCrew(({ members, retired }) => ({
      members: [...members, fresh(gone)],
      retired: retired.filter((one) => one.crew.id !== gone.id),
    }))
  }
  const save = (id: number | undefined, { account_label: account, ...agent }: NewCrew) => {
    const saved = { ...agent, account, id: id ?? 100 + crew.members.length }
    setCrew(({ members, retired }) => ({
      members: id === undefined ? [...members, fresh(saved)] : members.map((one) => (one.crew.id === id ? { ...one, crew: saved } : one)),
      retired,
    }))
    setOpen(id === undefined ? { what: 'sign-on', crew: saved, isNew: true } : null)
  }
  const retire = (gone: CrewView) => {
    setCrew(({ members, retired }) => ({
      members: members.filter((one) => one.crew.id !== gone.id),
      retired: [{ crew: gone, retired_at: Date.now(), finished: 2 }, ...retired],
    }))
    close()
  }
  if (page === 'hooks') return <Frame><Hooks /></Frame>
  if (page === 'accounts') {
    return <Frame><Accounts accounts={accounts} setAccounts={setAccounts} crew={crew.members.map((one) => one.crew)} /></Frame>
  }
  return (
    <Frame>
        <CrewPage
          {...crew}
          accounts={accounts}
          links={links}
          off={off}
          chosen={chosen?.crew.id ?? null}
          beside={chosen && (
            <WorkStrip member={chosen} links={links} pulls={pullsOf} onClose={() => { window.location.hash = 'crew' }} />
          )}
          onAdd={() => { setOpen({ what: 'form' }) }}
          onChange={(one) => { setOpen({ what: 'form', crew: one }) }}
          onShowSignOn={(one) => { setOpen({ what: 'sign-on', crew: one }) }}
          onRetire={(one) => { setOpen({ what: 'retire', crew: one }) }}
          onBringBack={back}
        />
        {open?.what === 'form' && (
          <AgentForm
            {...(open.crew && { was: open.crew })}
            crew={crew.members.map((one) => one.crew)}
            retired={crew.retired.map((one) => one.crew)}
            accounts={accounts}
            teams={[{ prefix: 'TST', name: 'Testing' }, { prefix: 'WEB', name: 'Website' }]}
            accountsHref={links.accounts}
            off={off}
            onSave={(agent) => { save(open.crew?.id, agent) }}
            onClose={close}
          />
        )}
        {open?.what === 'sign-on' && (
          <AgentSignOn crew={open.crew} accounts={accounts} isNew={open.isNew ?? false} onClose={close} />
        )}
        {open?.what === 'retire' && (
          <AgentRetire
            crew={open.crew}
            work={of(open.crew)?.work ?? fresh(open.crew).work}
            off={off}
            onRetire={() => { retire(open.crew) }}
            onClose={close}
          />
        )}
    </Frame>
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
  accounts: Account[]
  setAccounts: (change: (now: Account[]) => Account[]) => void
  crew: CrewView[]
}

/** Nothing is started here. `gallery-signed-in` is what a program says later. */
function Accounts({ accounts, setAccounts, crew }: AccountsProps) {
  const [signingIn, setSigningIn] = useState<string[]>(asked.has('asking') ? ['Gemini, in Antigravity'] : [])
  const [isAdding, setIsAdding] = useState(false)
  const [askedAt, setAskedAt] = useState(() => Date.now())
  useEffect(() => {
    const onSignedIn = (event: Event) => {
      const { detail } = event as CustomEvent<string>
      setAccounts((now) => now.map((one) => (one.label === detail ? { ...one, signed_in: 'plan' } : one)))
      setSigningIn((now) => now.filter((label) => label !== detail))
    }
    window.addEventListener('gallery-signed-in', onSignedIn)
    return () => { window.removeEventListener('gallery-signed-in', onSignedIn) }
  }, [setAccounts])
  return (
    <>
      <AccountsPage
        accounts={accounts}
        crew={crew}
        links={links}
        signingIn={signingIn}
        askedAt={askedAt}
        off={off}
        onAdd={() => { setIsAdding(true) }}
        onSignIn={({ label }) => { setSigningIn((now) => [...new Set([...now, label])]) }}
        onAskAgain={() => { setAskedAt(Date.now()) }}
      />
      {isAdding && (
        <AccountAdd
          accounts={accounts}
          off={off}
          onAdd={({ label, program, own_key }) => {
            const family = own_key ? 'GLM' : 'Claude'
            const added: Account = { label, program, own_key, family, signed_in: 'no', installed: true, own_folder: true, guide: null }
            setAccounts((now) => [...now, added])
            if (!own_key) setSigningIn((now) => [...now, label])
            setIsAdding(false)
          }}
          onClose={() => { setIsAdding(false) }}
        />
      )}
    </>
  )
}

function Hooks() {
  const [places, setPlaces] = useState<HookPlace[]>(() => hookPlaces.map((one) => (
    asked.has('trouble') && one.id === 'glm' ? { ...one, trouble: 'It isn’t valid JSON: a comma is missing in line 12.' } : one)))
  const [open, setOpen] = useState<{ does: 'add' | 'take_away'; place: HookPlace } | null>(null)
  const close = () => { setOpen(null) }
  return (
    <>
      <HooksPage
        places={places}
        links={links}
        off={off}
        onAdd={(place) => { setOpen({ does: 'add', place }) }}
        onTakeAway={(place) => { setOpen({ does: 'take_away', place }) }}
        onLookAgain={({ id }) => { setPlaces((now) => now.map((one) => (one.id === id ? { ...one, trouble: null } : one))) }}
      />
      {open && (
        <HooksChange
          {...open}
          change={asked.has('looking') ? null : { file: open.place.file, lines: linesOf(open.place) }}
          off={off}
          onYes={() => {
            const added = open.does === 'add'
            setPlaces((now) => now.map((one) => (one.id === open.place.id ? { ...one, added, last_sign: null } : one)))
            close()
          }}
          onClose={close}
        />
      )}
    </>
  )
}
