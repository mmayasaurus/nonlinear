import { useEffect, useState, type ReactNode } from 'react'
import { draftAfter, type Draft, type Drafting, type Sending } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import type { Around, MacNow, PhoneLinks, Waits } from '../phone/around.ts'
import { Phone } from '../phone/parts/phone.tsx'
import type { ProofState } from '../phone/parts/proof.tsx'
import { Both } from '../phone/screens/between/both.tsx'
import { Gone } from '../phone/screens/between/gone.tsx'
import { toGoThrough, Waiting } from '../phone/screens/waiting/waiting.tsx'
import { WaitingEnd, WaitingOne, type Going } from '../phone/screens/waiting/one.tsx'
import { Agent } from '../phone/screens/crew/agent.tsx'
import { Crew } from '../phone/screens/crew/crew.tsx'
import { Inbox, type InboxPart } from '../phone/screens/inbox/inbox.tsx'
import type { Hears, IssueChange } from '../phone/screens/issue/change.tsx'
import { Issue } from '../phone/screens/issue/issue.tsx'
import { Issues } from '../phone/screens/issues/issues.tsx'
import { NewIssue } from '../phone/screens/new/new.tsx'
import { AddToHome } from '../phone/screens/pair/add.tsx'
import { Digits, NotPaired, Paired, Paste, Scan } from '../phone/screens/pair/pair.tsx'
import { Search } from '../phone/screens/search/search.tsx'
import { Settings, type PhonePrefs } from '../phone/screens/settings/settings.tsx'
import { emptyDraft } from '../screens/new/draft.ts'
import { usualView } from '../screens/issues/view.ts'
import { hasWords } from '../parts/plain.ts'
import { finished, sortWaiting, type WaitingThing } from '../screens/waiting/sort.ts'
import { PriorityMark } from '../icons/marks.tsx'
import type { AskView } from '../wire/AskView.ts'
import type { IssueView } from '../wire/IssueView.ts'
import { usualLook, useLook } from '../theme/look.ts'
import { asked } from './asked.ts'
import film from './film.mp4?inline'
import { answered, asks as allAsks, away, check, choices, comment, faces, hits, HOUR, known, made, matters, members, MIN, NOW, notice, outside, page as usualIssue, passedOn, prefs as usualPrefs, rest, rows as allRows, saidOf, stuck, unsaid } from './phone-samples.ts'
import { NamesPage } from './part.tsx'
import './phone.css'

// The phone's pages, each in a frame as big as an iPhone: `gallery.html?only=phone` lists them,
// and `&show=PhoneAsk` shows one, by the name of its drawing. One can go on from there: it is one
// made-up phone. More of what can be so:
//
//   &size=least      320 by 568, an iPhone with a button below its screen. Else 390 by 844
//   &text=large      the biggest letters of the usual slider (23 pixels), or `largest` (53)
//   &mac=asleep      or `offline`, `used_up`
//   &keyboard=1      the room that an iPhone's keyboard takes
//   &refuse=1        the Mac says no to what is done
//   &real=1          the edges and the keyboard as the browser says them, and no frame
//
// What a page asked for is in `window.called`.

const query = new URLSearchParams(window.location.search)
const isSmall = query.get('size') === 'least'
const size = isSmall ? { width: 320, height: 568 } : { width: 390, height: 844 }
const keyboard = query.has('keyboard') ? (isSmall ? 260 : 292) : 0
const edges = { top: isSmall ? 20 : 54, bottom: isSmall ? 0 : 34, keyboard }
const letters = { large: 23, largest: 53 }[query.get('text') ?? '']

export function did(...what: (string | number)[]) {
  window.called = [...(window.called ?? []), what.join(' ')]
}

/** Drafts as the store keeps them, for as long as the page is open. */
function useDrafts(at: Record<string, Draft> = {}): Drafting {
  const [drafts, setDrafts] = useState(at)
  const keep = (name: string, to: (now: Draft | undefined) => Draft | null) => {
    setDrafts((now) => {
      const next = to(now[name])
      return { ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)), ...(next && { [name]: next }) }
    })
  }
  return {
    drafts,
    write: (name, text) => { keep(name, (now) => ({ from: now?.from ?? '', text })) },
    putAway: (name, sent) => { keep(name, (now) => draftAfter(now, sent)) },
    throwAway: (name) => { keep(name, () => null) },
  }
}

const to: PhoneLinks = {
  waiting: '#waiting', thing: (key) => `#thing/${key}`, through: '#through/1', inbox: '#inbox', issues: '#issues', issue: (id) => `#issue/${id}`,
  newIssue: '#new', search: '#search', crew: '#crew', agent: (id) => `#crew/${String(id)}`, settings: '#settings',
}

/** What is there when the page opens, and which page that is. */
interface Show {
  at: string
  mac?: MacNow['is']
  waits?: readonly Waits[]
  asks?: readonly AskView[]
  checks?: readonly IssueView[]
}

/** The names of the drawings, and a few states that have none. */
const change: Waits = { id: 'w4', is: 'change', issue: 'TST-14', says: 'Priority: High', at: NOW - MIN }
const takesBack = (one: Waits): Waits => ({ ...one, takeBack: () => undefined })
export const shows: Record<string, Show> = {
  PhoneWaits: { at: 'waiting' },
  PhoneWaitsNothing: { at: 'waiting', asks: [], checks: [] },
  PhoneWaitsNotice: { at: 'thing/ask-3', asks: [notice, ...allAsks] },
  PhoneAsk: { at: 'through/1' },
  PhoneCheck: { at: 'through/4' },
  PhoneSaid: { at: 'thing/ask-6' },
  PhoneSaidNothing: { at: 'thing/ask-7', asks: [unsaid] },
  PhoneAsleep: { at: 'waiting', mac: 'asleep', waits: [answered, comment] },
  PhoneOffline: { at: 'waiting', mac: 'offline', waits: [comment, made].map(takesBack) },
  PhoneUsedUp: { at: 'waiting', mac: 'used_up', waits: [comment].map(takesBack) },
  PhoneRefused: { at: 'waiting', waits: [{ ...answered, refused: 'agent-d is retired, so nobody reads this any more.', again: () => { did('again') }, letGo: () => { did('letGo') } }] },
  PhoneAdd: { at: 'add' },
  PhoneScan: { at: 'scan' },
  PhoneScanRefused: { at: 'scan/refused' },
  PhonePaste: { at: 'paste' },
  PhonePasteOld: { at: 'paste/old' },
  PhoneDigits: { at: 'digits' },
  PhoneNotPaired: { at: 'not/two' },
  PhoneTell: { at: 'tell' },
  PhoneInbox: { at: 'inbox' },
  PhoneInboxNothing: { at: 'inbox/nothing' },
  PhoneList: { at: 'issues' },
  PhoneListWaits: { at: 'issues', mac: 'offline', waits: [comment, made].map(takesBack) },
  PhoneIssue: { at: 'issue/TST-14' },
  PhoneIssueWaits: { at: 'issue/TST-14', mac: 'offline', waits: [comment, change].map(takesBack) },
  PhoneIssueStuck: { at: 'issue/TST-21' },
  PhoneIssueCheck: { at: 'issue/TST-6' },
  PhoneIssueOutside: { at: 'issue/TST-29' },
  PhoneNew: { at: 'new' },
  PhoneSearch: { at: 'search' },
  PhoneCrew: { at: 'crew' },
  PhoneCrewOne: { at: 'crew/1' },
  PhoneCrewFree: { at: 'crew/7' },
  PhoneSettings: { at: 'settings' },
  PhoneSettingsUnasked: { at: 'settings/unasked' },
  PhoneBoth: { at: 'both' },
  PhoneGone: { at: 'gone' },
}

function useHash(first: string): string {
  const [at, setAt] = useState(() => window.location.hash.slice(1) || first)
  useEffect(() => {
    const look = () => { setAt(window.location.hash.slice(1) || first) }
    window.addEventListener('hashchange', look)
    return () => { window.removeEventListener('hashchange', look) }
  }, [first])
  return at
}
const goTo = (address: string) => { window.location.hash = address }

function MadeUpPhone({ show }: { show: Show }) {
  const at = useHash(show.at)
  const [asks, setAsks] = useState(show.asks ?? [...allAsks, passedOn])
  const [checks, setChecks] = useState(show.checks ?? [check.issue])
  const [waits, setWaits] = useState(show.waits ?? [])
  const [going, setGoing] = useState<Going>()
  const [isNotMine, setNotMine] = useState(false)
  const [late, setLate] = useState<{ saw: string }>()
  const [refused, setRefused] = useState<string>()
  const [proofs, setProofs] = useState<Record<number, ProofState>>({})
  // Who goes through all of it goes by how it was at the first press, or the count would change.
  const [round, setRound] = useState<WaitingThing[]>(() => toGoThrough({ asks, checks, waits }))
  const writing = useDrafts()
  const [rows, setRows] = useState(allRows)
  const [view, setView] = useState(usualView)
  const [draft, setDraft] = useState(() => ({ ...emptyDraft('d1', { team: 'TST', project: 1, priority: 3 }) }))
  const [typed, setTyped] = useState(query.get('typed') ?? '')
  const [prefs, setPrefs] = useState<PhonePrefs>(usualPrefs)
  const [tell, setTell] = useState<Hears>('needs_me')
  const [part, setPart] = useState<InboxPart>('matters')
  const [readAt, setReadAt] = useState<ReadonlySet<number>>(new Set())
  const [issue, setIssue] = useState<Record<string, IssueView>>(() => Object.fromEntries([usualIssue, check, outside, stuck].map((one) => [one.issue.id, one.issue])))
  const [code, setCode] = useState('')
  const sending: Sending = { isSaving: false, refused }

  const isMac = show.mac ?? (query.get('mac') as MacNow['is'] | null) ?? 'here'
  const mac: MacNow = { is: isMac, at: isMac === 'here' ? NOW - 4_000 : NOW - 80 * MIN, until: NOW + 3 * HOUR }
  const all = toGoThrough({ asks, checks, waits })
  const around: Around = {
    mac, to, owner: 'Somebody', count: all.length, hasNews: true,
    waits: waits.map((one) => (one.takeBack ? { ...one, takeBack: () => { did('takeBack', one.id); setWaits((now) => now.filter(({ id }) => id !== one.id)) } } : one)),
  }
  const [place, name = ''] = at.split('/')
  const step = place === 'through' ? Number(name) : 0

  const keys = (some: readonly WaitingThing[]) => some.map(({ key }) => key).join()
  if (step === 1 && going === undefined && keys(round) !== keys(all)) setRound(all)
  useEffect(() => {
    if (!going) return
    const timer = window.setTimeout(() => { setGoing(undefined) }, going.seconds * 1000)
    return () => { window.clearTimeout(timer) }
  }, [going])

  const goOn = () => { if (step > 0) goTo(`through/${String(step + 1)}`) }
  /** The Mac says yes, or no with `&refuse=1`. */
  const ask = (what: string, yes: () => void) => {
    did(what)
    if (query.has('refuse')) setRefused('Somebody has just put this issue in the trash.')
    else { setRefused(undefined); yes() }
  }
  const proof = ({ id }: { id: number }) => proofs[id] ?? { is: 'on_your_mac' as const }
  const bring = ({ id, name: file }: { id: number; name: string }) => {
    did('fetch', file)
    setProofs({ ...proofs, [id]: { is: 'coming' } })
    window.setTimeout(() => { setProofs((now) => ({ ...now, [id]: { is: 'here', url: proofOf(file) } })) }, 300)
  }
  const one = (thing: WaitingThing) => (
    <WaitingOne
      key={at}
      around={around}
      thing={thing}
      crew={faces}
      through={step > 0 ? { at: step, of: round.length, later: `#through/${String(step + 1)}` } : undefined}
      going={going}
      writing={writing}
      sending={sending}
      isNotMine={isNotMine}
      late={late}
      onAnswer={(id, answer, then) => {
        ask(`answer ${String(id)} ${answer}`, () => {
          then()
          const was = asks
          setAsks(asks.filter((ask) => ask.id !== id))
          setGoing({
            to: asks.find((ask) => ask.id === id)?.crew ?? 'an agent', answer, seconds: 5,
            onTakeBack: () => { did('takeBack', id); setAsks(was); setGoing(undefined); if (step > 0) goTo(`through/${String(step)}`) },
          })
          goOn()
        })
      }}
      onMine={(id) => { ask(`mine ${String(id)}`, () => { setAsks(asks.filter((ask) => ask.id !== id)); goTo('waiting') }) }}
      onNotMine={(id) => {
        ask(`notMine ${String(id)}`, () => {
          setNotMine(true)
          setAsks(asks.map((ask) => (ask.id === id ? { ...ask, answer: null, answered_at: null, reported_by: null, reopened_at: NOW } : ask)))
        })
      }}
      onClose={(id) => { ask(`close ${String(id)}`, () => { setAsks(asks.filter((ask) => ask.id !== id)); goTo('waiting') }) }}
      onCheck={({ issue, finishedAt, pass, text }, then) => {
        // A yes or no is to one piece of work, and the Mac has to hear to which.
        const seen = finishedAt === finished(check.issue).finishedAt ? 'as seen' : 'something else'
        ask(`check ${issue} ${seen} ${String(pass)} ${text}`, () => {
          if (query.has('late') && !late) { setLate({ saw: check.issue.comments[0]?.body ?? '' }); return }
          then()
          setChecks([])
          if (step > 0) goOn()
          else goTo('waiting')
        })
      }}
      proof={proof}
      onFetch={bring}
    />
  )
  const wait = (more: Pick<Waits, 'is' | 'issue' | 'says'>) => { setWaits((now) => [...now, { id: `w${String(now.length + 10)}`, at: NOW, ...more, ...(isMac !== 'here' && { takeBack: () => undefined }) }]) }
  /** What the owner picks shows at once, on its page and in the list. */
  const change = (id: string, made: IssueChange) => {
    did('change', id, JSON.stringify(made))
    const put = (some: Partial<IssueView>) => { setIssue((now) => { const one = now[id]; return one ? { ...now, [id]: { ...one, ...some } } : now }) }
    switch (made.is) {
      case 'status': {
        const status = choices.statuses.find((one) => one.id === made.to)
        if (status) put({ status: status.name, status_kind: status.kind })
        break
      }
      case 'priority': put({ priority: made.to }); break
      case 'due': put({ due_on: made.to }); break
      case 'project': put({ project: made.to }); break
      case 'labels': put({ labels: made.to.flatMap((one) => choices.labels.find((label) => label.id === one)?.name ?? []) }); break
      case 'tell': setTell(made.to); break
      case 'end_claim': put({ claim: null }); break
      case 'trash': setRows((now) => now.filter((row) => row.id !== id)); goTo('issues'); break
    }
  }
  const say = (id: string, text: string, then: () => void) => { ask(`comment ${id} ${text}`, () => { then(); wait({ is: 'comment', issue: id, says: text }) }) }
  const read = <T extends { id: number; read_at: number | null }>(some: readonly T[]) => some.map((one) => (readAt.has(one.id) ? { ...one, read_at: NOW } : one))
  const words = typed.trim()

  const pages: Record<string, () => ReactNode> = {
    add: () => <AddToHome address="nonlinear.example" />,
    scan: () => <Scan sees={null} isRefused={name === 'refused'} paste="#paste" onPhoto={(photo) => { did('photo', photo.name) }} />,
    paste: () => (
      <Paste
        scan="#scan" code={name === 'old' && code === '' ? 'nl1.7Kq2…vT9e' : code} problem={name === 'old' && code === '' ? 'old' : undefined}
        onType={setCode} onPaste={() => { did('paste') }} onUse={() => { did('use', code); goTo('digits') }}
      />
    ),
    digits: () => <Digits digits="417082" onDifferent={() => { did('different'); goTo('not/different') }} />,
    not: () => <NotPaired why={name === 'two' || name === 'no' || name === 'old' ? name : 'different'} scan="#scan" />,
    tell: () => <Paired issues={42} waiting={4} example="agent-d has a question" onAskIPhone={() => { did('askIPhone') }} notNow="#waiting" />,
    inbox: () => {
      const isNothing = name === 'nothing'
      return (
        <Inbox
          around={around}
          away={isNothing ? null : { since: away.since, look: read(away.look), well: read(away.well) }}
          matters={isNothing ? [] : read(matters)}
          rest={isNothing ? [] : read(rest)}
          part={part}
          onPart={setPart}
          titleOf={(id) => rows.find((row) => row.id === id)?.title}
          onRead={(ids) => { did('read', ids.join()); setReadAt(new Set([...readAt, ...ids])) }}
        />
      )
    },
    issues: () => <Issues around={around} rows={rows} known={known} view={view} onView={setView} />,
    issue: () => {
      const one = issue[name]
      const sample = [usualIssue, check, outside, stuck].find((some) => some.issue.id === name)
      if (!one) return <Issues around={around} rows={rows} known={known} view={view} onView={setView} />
      return (
        <Issue
          around={around} issue={one} history={sample?.history ?? []} isMore choices={choices} crew={faces} tell={tell} writing={writing} sending={sending}
          onChange={(made) => { change(name, made) }} onComment={(text, then) => { say(name, text, then) }} proof={proof} onFetch={bring}
        />
      )
    },
    new: () => (
      <NewIssue
        draft={draft} onChange={setDraft} choices={choices} cancel="#issues" sending={sending}
        onCreate={() => { ask(`create ${JSON.stringify([draft.title, draft.status, draft.priority, draft.labels, draft.project, draft.dueOn])}`, () => { wait({ is: 'new', issue: null, says: draft.title }); setDraft(emptyDraft('d2', { team: 'TST', project: 1 })); goTo('issues') }) }}
      />
    ),
    search: () => (
      <Search
        to={to} cancel="#issues" typed={typed} onType={setTyped} crew={faces} days={14}
        found={{ words: typed, hits: words === '' ? [] : hits.filter((hit) => hasWords(`${hit.title} ${hit.snippet}`, words)) }}
      />
    ),
    crew: () => {
      const member = members.find(({ crew }) => String(crew.id) === name)
      return member
        ? <Agent around={around} member={member} saidOf={saidOf} pullHref={({ number }) => `https://example.com/pull/${String(number)}`} writing={writing} sending={sending} onComment={say} />
        : <Crew around={around} members={query.has('nobody') ? [] : members} saidOf={saidOf} />
    },
    settings: () => (
      <Settings
        around={around} name="Somebody’s iPhone" back="#waiting" prefs={prefs} notices={name === 'unasked' ? 'unasked' : name === 'off' ? 'off' : 'on'} kept={3_140_000} macLook={usualLook}
        onChange={(some) => { did('prefs', JSON.stringify(some)); setPrefs({ ...prefs, ...some }) }} onAskIPhone={() => { did('askIPhone') }}
      />
    ),
    waiting: () => <Waiting around={around} asks={asks} checks={checks} crew={faces} />,
    thing: () => {
      const { notice: notices, question, check: toCheck, said, over } = sortWaiting(asks, checks)
      const thing = [...notices, ...question, ...toCheck, ...said, ...over].find(({ key }) => key === name)
      return thing ? one(thing) : <WaitingEnd around={around} left={all.length} going={going} />
    },
    through: () => {
      const thing = round[step - 1]
      return thing ? one(thing) : <WaitingEnd around={around} left={all.length} going={going} />
    },
    both: () => (
      <>
        <Waiting around={around} asks={asks} checks={checks} crew={faces} />
        <Both
          issue="TST-14"
          title="agent-a changed the priority before your change came in"
          sub="You changed it at 3:20 PM, without internet."
          theirs={{ icon: <PriorityMark level={2} size={24} silent />, press: 'Keep High', note: 'agent-a set it at 3:31 PM', onPress: () => { did('both theirs'); goTo('waiting') } }}
          mine={{ icon: <PriorityMark level={3} size={24} silent />, press: 'Change it to Medium', note: 'Yours, from 3:20 PM', onPress: () => { did('both mine'); goTo('waiting') } }}
          isOpen
          onClose={() => { did('both later'); goTo('waiting') }}
        />
      </>
    ),
    gone: () => <Gone pair="#scan" />,
  }
  return pages[place ?? '']?.() ?? pages['waiting']?.()
}

/** A film from the gallery, or a picture that is drawn here. Both as bytes of the page's own. */
function proofOf(name: string): string {
  if (name.endsWith('.mov')) {
    // It comes along with the page, as base64. Only the store asks for anything.
    const bytes = Uint8Array.from(atob(film.slice(film.indexOf(',') + 1)), (one) => one.charCodeAt(0))
    return URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
  }
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 400
  const pen = canvas.getContext('2d')
  if (pen) {
    const colors = getComputedStyle(document.documentElement)
    const [ground, lines] = ['--sel', '--acc'].map((color) => colors.getPropertyValue(color))
    pen.fillStyle = ground ?? ''
    pen.fillRect(0, 0, 640, 400)
    pen.fillStyle = lines ?? ''
    for (let y = 60; y < 360; y += 60) pen.fillRect(60, y, 520 - y, 18)
  }
  return canvas.toDataURL('image/png')
}

/** `gallery.html?only=phone`. */
export function PhoneScreens() {
  useLook(asked())
  useEffect(() => {
    if (letters !== undefined) document.documentElement.style.fontSize = `${String(letters)}px`
  }, [])
  const show = query.get('show')
  const found = show !== null && Object.hasOwn(shows, show) ? shows[show] : undefined
  if (!found) return <NamesPage unknown={show} names={Object.keys(shows).map((name) => ({ name, href: `/gallery.html?only=phone&show=${name}` }))} />
  const inside = (
    <LinksProvider openLink={(address) => { did('open', address) }} issue={(id) => (id === 'TST-14' ? { title: check.issue.title, href: '#issue/TST-14' } : undefined)}>
      <MadeUpPhone show={found} />
    </LinksProvider>
  )
  if (query.has('real')) return <div className="phone-page"><Phone>{inside}</Phone></div>
  return (
    <div className="phone-list">
      <div className="phone-frame" data-small={isSmall || undefined} style={size}>
        <div className="phone-frame-top" aria-hidden="true" style={{ height: edges.top }}><span>2:47</span><span className="phone-frame-battery" /></div>
        <Phone edges={edges}>{inside}</Phone>
        {keyboard > 0 && <div className="phone-frame-keys" aria-hidden="true" style={{ height: keyboard }}>The keyboard</div>}
        {edges.bottom > 0 && <div className="phone-frame-home" aria-hidden="true" />}
      </div>
    </div>
  )
}
