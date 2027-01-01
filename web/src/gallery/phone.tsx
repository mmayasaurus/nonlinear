import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Drafting, Sending } from '../parts/drafts.ts'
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
import { aboutAgent, commentOn } from '../phone/screens/crew/drafts.ts'
import { Inbox, type InboxPart } from '../phone/screens/inbox/inbox.tsx'
import type { Hears, IssueActions, IssueChange } from '../phone/screens/issue/change.tsx'
import { COMMENT, Issue } from '../phone/screens/issue/issue.tsx'
import { Issues } from '../phone/screens/issues/issues.tsx'
import { NewIssue } from '../phone/screens/new/new.tsx'
import { together } from '../phone/screens/new/together.ts'
import { AddToHome } from '../phone/screens/pair/add.tsx'
import { Digits, NotPaired, Paired, Paste, Scan } from '../phone/screens/pair/pair.tsx'
import { Search } from '../phone/screens/search/search.tsx'
import { Settings, type PhonePrefs } from '../phone/screens/settings/settings.tsx'
import { emptyDraft } from '../screens/new/draft.ts'
import { labelInFull } from '../screens/issues/edits.ts'
import { isOfTeam } from '../screens/issues/of-team.ts'
import { usualView } from '../screens/issues/view.ts'
import { statusOf } from '../screens/issues/words.tsx'
import { hasWords } from '../parts/plain.ts'
import { answerDraft, choiceOf } from '../parts/question.tsx'
import { checkDrafts } from '../parts/verdict.tsx'
import { finished, sortWaiting, type WaitingThing } from '../screens/waiting/sort.ts'
import { PriorityMark } from '../icons/marks.tsx'
import type { AgentWork } from '../wire/AgentWork.ts'
import type { AskView } from '../wire/AskView.ts'
import type { IssueView } from '../wire/IssueView.ts'
import { usualLook, useLook } from '../theme/look.ts'
import { asked } from './asked.ts'
import { madeUp } from './made-up-store.ts'
import film from './film.mp4?inline'
import { answered, asks as allAsks, away, check, choices, comment, faces, hits, HOUR, known, made, matters, members, MIN, NOW, notice, outside, outsideCheck, page as usualIssue, passedOn, prefs as usualPrefs, projects, rest, rows as allRows, saidOf, stuck, twoTeams, unsaid, withPdf } from './phone-samples.ts'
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
//   &slow=800        it takes so many milliseconds for that
//   &real=1          the edges and the keyboard as the browser says them, and no frame
//
// What a page asked for is in `window.called`. The event `gallery-do` says what happens meanwhile,
// such as `answered`: see `meanwhile` below. With `holds` the Mac keeps its answers until `answers`.

const query = new URLSearchParams(window.location.search)
const isSmall = query.get('size') === 'least'
const size = isSmall ? { width: 320, height: 568 } : { width: 390, height: 844 }
const keyboard = query.has('keyboard') ? (isSmall ? 260 : 292) : 0
const edges = { top: isSmall ? 20 : 54, bottom: isSmall ? 0 : 34, keyboard }
const letters = { large: 23, largest: 53 }[query.get('text') ?? '']

export function did(...what: (string | number)[]) {
  window.called = [...(window.called ?? []), what.join(' ')]
}

const store = madeUp()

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
  /** Instead of the usual one with this ID. */
  issue?: IssueView
  issues?: typeof twoTeams
}

/** The names of the drawings, and a few states that have none. */
const change: Waits = { id: 'w4', is: 'change', issue: 'TST-14', says: 'Priority: High', at: NOW - MIN }
const NO = 'This issue was just moved to Trash.'
const isRefused = (one: Waits): Waits => ({ ...one, refused: NO, again: () => { did('again', one.id) }, letGo: () => undefined })
const takesBack = (one: Waits): Waits => ({ ...one, takeBack: () => undefined })
export const shows: Record<string, Show> = {
  PhoneWaits: { at: 'waiting' },
  PhoneWaitsNothing: { at: 'waiting', asks: [], checks: [] },
  PhoneWaitsNotice: { at: 'thing/ask-3', asks: [notice, ...allAsks] },
  PhoneAsk: { at: 'through/1' },
  PhoneCheck: { at: 'through/4' },
  PhoneCheckOutside: { at: 'thing/check-TST-6', checks: [outsideCheck] },
  PhoneSaid: { at: 'thing/ask-6' },
  PhoneSaidNothing: { at: 'thing/ask-7', asks: [unsaid] },
  PhoneAsleep: { at: 'waiting', mac: 'asleep', waits: [answered, comment] },
  PhoneOffline: { at: 'waiting', mac: 'offline', waits: [comment, made].map(takesBack) },
  PhoneUsedUp: { at: 'waiting', mac: 'used_up', waits: [comment].map(takesBack) },
  PhoneRefused: { at: 'waiting', waits: [{ ...answered, refused: 'agent-d is retired, so nobody reads this any more.', again: () => { did('again', 'w2') }, letGo: () => undefined }] },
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
  PhoneListTwoTeams: { at: 'issues', issues: twoTeams },
  PhoneIssue: { at: 'issue/TST-14' },
  PhoneIssueWaits: { at: 'issue/TST-14', mac: 'offline', waits: [comment, change].map(takesBack) },
  PhoneIssueRefused: { at: 'issue/TST-14', waits: [comment, change].map(isRefused) },
  PhoneIssueStuck: { at: 'issue/TST-21' },
  PhoneIssueCheck: { at: 'issue/TST-6' },
  PhoneIssueOutside: { at: 'issue/TST-29' },
  PhoneIssuePdf: { at: 'issue/TST-14', issue: withPdf },
  PhoneIssueTwoLabels: { at: 'issue/TST-14', issue: { ...usualIssue.issue, labels: ['Small'] } },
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

const firstDraft = emptyDraft('d1', { team: 'TST', project: 1, priority: 3 })
const nextDraft = emptyDraft('d2', { team: 'TST', project: 1 })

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

/** The drafts of one thing, for a page that isn't always there. */
function WithDrafts({ of, children }: { of: string; children: (writing: Drafting) => ReactNode }) {
  return children(store.useDrafts(of))
}

function MadeUpPhone({ show }: { show: Show }) {
  const at = useHash(show.at)
  const [asks, setAsks] = useState(show.asks ?? [...allAsks, passedOn])
  const [checks, setChecks] = useState(show.checks ?? [check.issue])
  const [waits, setWaits] = useState(show.waits ?? [])
  const [going, setGoing] = useState<readonly Going[]>([])
  const [notMine, setNotMine] = useState<number>()
  const [late, setLate] = useState<{ saw: string }>()
  /** Everything that was sent, by what it is about, and how far it is. */
  const [sent, setSent] = useState<Readonly<Record<string, Sending>>>({})
  const held = useRef<(() => void)[]>(null)
  const [proofs, setProofs] = useState<Record<number, ProofState>>({})
  // Who goes through all of it goes by how it was at the first press, or the count would change.
  const [round, setRound] = useState<WaitingThing[]>(() => toGoThrough({ asks, checks, waits }))
  const [crew, setCrew] = useState(members)
  const drafts = store.useAllDrafts()
  const draftsNow = useRef(drafts)
  useLayoutEffect(() => { draftsNow.current = drafts })
  const [rows, setRows] = useState(show.issues?.rows ?? allRows)
  const [view, setView] = useState(usualView)
  const [draft, setDraft] = useState(firstDraft)
  const last = useRef(10)
  /** The drafts that comments were sent from. */
  const [sentFrom, setSentFrom] = useState<Readonly<Record<string, readonly [about: string, name: string]>>>({})
  /** What new issues had that aren't on the Mac yet. */
  const [filed, setFiled] = useState<Readonly<Record<string, typeof draft>>>({})
  const [typed, setTyped] = useState(query.get('typed') ?? '')
  const [prefs, setPrefs] = useState<PhonePrefs>(usualPrefs)
  const [tell, setTell] = useState<Record<string, Hears>>({})
  const [part, setPart] = useState<InboxPart>('matters')
  const [awayNow, setAway] = useState(away)
  const [finds, setFinds] = useState(hits)
  /** What the other one set, before the owner's change came in. */
  const [theirs, setTheirs] = useState({ name: 'High', level: 2 })
  const [readAt, setReadAt] = useState<ReadonlySet<number>>(new Set())
  const [issue, setIssue] = useState<Record<string, IssueView>>(() => ({ ...Object.fromEntries([usualIssue, check, outside, stuck].map((one) => [one.issue.id, one.issue])), ...(show.issue && { [show.issue.id]: show.issue }) }))
  const [code, setCode] = useState('')
  /** As one `useSend()` for each thing: the no to one answer doesn't stand at the next question. */
  const sendingOf = (what: string): Sending => sent[what] ?? { isSaving: false, refused: undefined }

  const [isMac, setMac] = useState(show.mac ?? (query.get('mac') as MacNow['is'] | null) ?? 'here')
  const mac: MacNow = { is: isMac, at: isMac === 'here' ? NOW - 4_000 : NOW - 80 * MIN, until: NOW + 3 * HOUR }
  const all = toGoThrough({ asks, checks, waits })
  /** Words that don't go out any more come back into their draft, before what was written since. */
  const comeBack = (about: string, name: string, words: string) => {
    const now = draftsNow.current.find((some) => some.about === about && some.name === name)?.text ?? ''
    store.write(about, name, now.trim() === '' ? words : `${words}\n\n${now}`)
  }
  const gone = (one: Waits, how: string) => () => {
    did(how, one.id)
    setWaits((now) => now.filter(({ id }) => id !== one.id))
    if (one.is === 'comment' && one.issue !== null) comeBack(...(sentFrom[one.id] ?? [one.issue, COMMENT]), one.says)
    else if (one.is === 'new') setDraft((now) => together(filed[one.id] ?? { ...nextDraft, title: one.says }, now, now.id === firstDraft.id ? firstDraft : nextDraft))
  }
  const around: Around = {
    mac, to, owner: 'Somebody', count: all.length, hasNews: true,
    waits: waits.map((one) => ({ ...one, takeBack: one.takeBack && gone(one, 'takeBack'), letGo: one.letGo && gone(one, 'letGo') })),
  }
  const [place, name = ''] = at.split('/')
  const step = place === 'through' ? Number(name) : 0

  const keys = (some: readonly WaitingThing[]) => some.map(({ key }) => key).join()
  const [from, setFrom] = useState(at)
  if (at !== from) {
    setFrom(at)
    if (step === 1 && !from.startsWith('through') && keys(round) !== keys(all)) setRound(all)
  }

  const asItIs = (key: string) => Object.values(sortWaiting(asks, checks)).flat().find((some) => some.key === key)
  const goOn = () => { if (step > 0) goTo(`through/${String(step + 1)}`) }
  /** The Mac says yes, or no with `&refuse=1`. */
  const ask = (about: string, what: string, yes: () => void) => {
    did(what)
    const answer = () => {
      setSent((now) => ({ ...now, [about]: { isSaving: false, refused: query.has('refuse') ? NO : undefined } }))
      if (!query.has('refuse')) yes()
    }
    if (!held.current && !query.has('slow')) { answer(); return }
    setSent((now) => ({ ...now, [about]: { isSaving: true, refused: undefined } }))
    if (held.current) held.current.push(answer)
    else window.setTimeout(answer, Number(query.get('slow')))
  }
  const everyIssue = (does: (one: IssueView) => IssueView) => { setIssue((now) => Object.fromEntries(Object.entries(now).map(([id, one]) => [id, does(one)]))) }
  const agentA = (does: (work: AgentWork) => AgentWork) => { setCrew((now) => now.map((one) => (one.crew.id === 1 ? { ...one, work: does(one.work) } : one))) }
  /** What somebody else does meanwhile, by its name, as a test says it. */
  const meanwhile: Record<string, () => void> = {
    holds: () => { held.current ??= [] },
    answers: () => { const all = held.current ?? []; held.current = null; for (const one of all) one() },
    /** The first question gets its answer on the Mac. */
    answered: () => { setAsks((now) => now.map((one) => (one.id === 15 ? { ...one, answer: 'Remove them right away', answered_at: Date.now() } : one))) },
    /** The agent finishes the work once more. */
    anew: () => {
      const again = (one: IssueView): IssueView => ({ ...one, comments: [...one.comments, ...one.comments.slice(-1).map((last) => ({ ...last, id: last.id + 1, body: 'Now the card shows it at once, too.', at: Date.now() }))] })
      setChecks((now) => now.map(again))
      setIssue((now) => ({ ...now, [check.issue.id]: again(now[check.issue.id] ?? check.issue) }))
    },
    /** agent-a takes another issue, or has none any more. */
    moves: () => { setCrew((now) => now.map((one) => (one.crew.id === 1 ? { ...one, work: { ...one.work, has: one.work.has.map((row) => ({ ...row, id: 'TST-99', title: 'Another one' })) } } : one))) },
    /** Somebody else has TST-14 now. */
    'hands over': () => { setIssue((now) => { const one = now['TST-14']; return one?.claim ? { ...now, 'TST-14': { ...one, claim: { ...one.claim, crew: 'agent-c', since: Date.now() } } } : now }) },
    /** TST-14 goes to another group of the list, and agent-a to another one of the crew. */
    'goes on': () => {
      setRows((now) => now.map((row) => (row.id === 'TST-14' ? { ...row, status: 4, status_kind: 'review' } : row)))
      setCrew((now) => now.map((one) => (one.crew.id === 1 ? { ...one, work: { ...one.work, has: one.work.has.map((row) => ({ ...row, flags: ['waiting_on_you' as const] })), waiting_on_you: 1 } } : one)))
    },
    /** The next issue of the other team goes on to "In progress". */
    'next goes on': () => {
      setRows((now) => {
        const next = now.find(({ id, status }) => id.startsWith('WEB') && status !== 12)
        return now.map((row) => (row === next ? { ...row, status: 12, status_kind: 'progress' } : row))
      })
    },
    /** The Mac didn't take the answer to the first question, so that one is on its way again. */
    'waits again': () => { setWaits((now) => [...now, answered]) },
    /** What the owner has begun to write on the Mac about the work that waits for a check. */
    'saw it': () => { store.write(check.issue.id, checkDrafts(finished(check.issue).finishedAt).saw, 'I tried it with a label.') },
    /** agent-a is retired. */
    retires: () => { setCrew((now) => now.filter((one) => one.crew.id !== 1)) },
    /** agent-a signs off, with its issue. */
    leaves: () => { setCrew((now) => now.map((one) => (one.crew.id === 1 ? { ...one, crew: { ...one.crew, on_shift: false }, working: false } : one))) },
    rests: () => { setCrew((now) => now.map((one) => (one.crew.id === 1 ? { ...one, work: { ...one.work, has: [] } } : one))) },
    /** The Mac takes all that waits. */
    takes: () => { setWaits([]) },
    /** The answer to the question on this page waits on the phone, and no send was tried yet. */
    'waits here': () => { setWaits((now) => [...now, takesBack({ ...answered, thing: name })]) },
    /** The Mac takes nothing of what waits. */
    refuses: () => { setWaits((now) => now.map((one) => isRefused({ ...one, takeBack: undefined }))) },
    /** All that waits is being sent now, so nothing of it can be taken back or let go. */
    'goes out': () => { setWaits((now) => now.map((one) => ({ ...one, refused: undefined, takeBack: undefined, again: undefined, letGo: undefined }))) },
    /** Everything that waits for the owner is answered on the Mac. */
    'all answered': () => { setAsks([]); setChecks([]) },
    /** So are the questions that stand in the talk of an issue. */
    'answered there': () => { everyIssue((one) => ({ ...one, asks: one.asks.map((ask) => ({ ...ask, answer: ask.answer ?? 'Keep trying', answered_at: ask.answered_at ?? Date.now() })) })) },
    /** Nobody has any issue any more. */
    'lets go': () => { everyIssue((one) => ({ ...one, claim: null })) },
    /** The films that showed something are put in the trash. */
    'trashes the film': () => {
      const without = (one: IssueView): IssueView => ({ ...one, done_means: one.done_means.map((line) => (line.attachment?.name.endsWith('.mov') ? { ...line, attachment: null, gone_file: { id: line.attachment.id, removed: false } } : line)) })
      setChecks((now) => now.map(without))
      everyIssue(without)
    },
    /** Somebody takes the first line of "Done means" away. */
    'takes a line away': () => { everyIssue((one) => ({ ...one, done_means: one.done_means.slice(1) })) },
    sleeps: () => { setMac('asleep') },
    wakes: () => { setMac('here') },
    /** Something newer is found with the same words, and the newest of all is found no more. */
    'finds another': () => { setFinds((now) => [...now.slice(-1).map((one) => ({ ...one, id: 'TST-28', snippet: 'Can an undo be undone?', at: NOW })), ...now]) },
    'loses the newest': () => { setFinds((now) => { const newest = Math.max(...now.map((one) => one.at)); return now.filter((one) => one.at !== newest) }) },
    /** What became of TST-6 last, as far as agent-a goes, is something else now. */
    'sends back': () => { agentA((work) => ({ ...work, lately: work.lately.map((one) => (one.row.id === 'TST-6' ? { row: { ...one.row, flags: [] }, what: 'sent_back', at: Date.now() } : one)) })) },
    /** The pull request of agent-a's issue belongs to another one. */
    'loses the pull request': () => { agentA((work) => ({ ...work, has: work.has.map((row) => ({ ...row, pulls: [] })) })) },
    /** What went well is open again. */
    'nothing went well': () => { setAway((now) => ({ ...now, well: [] })) },
    /** The other one changes the same thing once more. */
    'changes it again': () => { setTheirs({ name: 'Low', level: 4 }) },
  }
  const hear = useEffectEvent((event: Event) => { meanwhile[(event as CustomEvent<string>).detail]?.() })
  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener('gallery-do', (event) => { hear(event) }, { signal: listening.signal })
    return () => { listening.abort() }
  }, [])
  const proof = ({ id }: { id: number }) => proofs[id] ?? { is: 'on_your_mac' as const }
  const bring = ({ id, name: file }: { id: number; name: string }) => {
    did('fetch', file)
    setProofs({ ...proofs, [id]: { is: 'coming' } })
    window.setTimeout(() => { setProofs((now) => ({ ...now, [id]: { is: 'here', url: proofOf(file) } })) }, 300)
  }
  const open = ({ name: file }: { name: string }, url: string) => { did('open', file, url) }
  const aboutOf = (thing: WaitingThing) => (thing.kind === 'check' ? thing.issue.id : thing.ask.issue ?? thing.key)
  const one = (thing: WaitingThing) => (
    <WithDrafts of={aboutOf(thing)}>{(writing) => (
    <WaitingOne
      around={around}
      thing={thing}
      crew={faces}
      through={step > 0 ? { at: step, of: round.length, later: `#through/${String(step + 1)}` } : undefined}
      going={going}
      writing={writing}
      sending={sendingOf(thing.key)}
      isNotMine={thing.kind !== 'check' && thing.ask.id === notMine}
      late={late}
      onAnswer={(id, answer, then) => {
        ask(thing.key, `answer ${String(id)} ${answer}`, () => {
          then()
          const was = asks.find((ask) => ask.id === id)
          setAsks((now) => now.map((ask) => (ask.id === id ? { ...ask, answer, answered_at: Date.now(), reported_by: null } : ask)))
          const mine = `going ${String(++last.current)}`
          const over = () => { setGoing((now) => now.filter((one) => one.id !== mine)) }
          // Each one has its own time, however quickly the next one is given.
          window.setTimeout(over, 5000)
          setGoing((now) => [{
            id: mine, to: was?.crew ?? 'an agent', answer, seconds: 5,
            onTakeBack: () => {
              did('takeBack', id)
              setAsks((now) => now.map((ask) => (ask.id === id && was ? was : ask)))
              // Words of one's own come back into the field.
              if (was && !was.choices.some((one) => choiceOf(one).answer === answer)) {
                comeBack(aboutOf(thing), answerDraft(id), answer)
              }
              over()
              if (step > 0) goTo(`through/${String(step)}`)
            },
          }, ...now])
          goOn()
        })
      }}
      onMine={(id) => { ask(thing.key, `mine ${String(id)}`, () => { setAsks((now) => now.filter((ask) => ask.id !== id)); goTo('waiting') }) }}
      onNotMine={(id) => {
        ask(thing.key, `notMine ${String(id)}`, () => {
          setNotMine(id)
          setAsks((now) => now.map((ask) => (ask.id === id ? { ...ask, answer: null, answered_at: null, reported_by: null, reopened_at: NOW } : ask)))
        })
      }}
      onClose={(id) => { ask(thing.key, `close ${String(id)}`, () => { setAsks((now) => now.filter((ask) => ask.id !== id)); goTo('waiting') }) }}
      onCheck={({ issue, finishedAt, pass, text }, then) => {
        // A yes or no is to one piece of work, and the Mac has to hear to which.
        const seen = finishedAt === finished(check.issue).finishedAt ? 'as seen' : 'something else'
        ask(thing.key, `check ${issue} ${seen} ${String(pass)} ${text}`, () => {
          if (query.has('late') && !late) { setLate({ saw: check.issue.comments[0]?.body ?? '' }); return }
          then()
          setChecks([])
          if (step > 0) goOn()
          else goTo('waiting')
        })
      }}
      proof={proof}
      onFetch={bring}
      onOpen={open}
    />
    )}</WithDrafts>
  )
  const wait = (more: Pick<Waits, 'is' | 'issue' | 'says'>) => {
    const id = `w${String(++last.current)}`
    setWaits((now) => [...now, { id, at: NOW, ...more, ...(isMac !== 'here' && { takeBack: () => undefined }) }])
    return id
  }
  const data = show.issues?.known ?? known
  /** What the owner picks shows at once, on its page and in the list. */
  const change = (id: string, made: IssueChange) => {
    did('change', id, JSON.stringify(made))
    const put = (some: Partial<IssueActions['issue']>) => {
      setIssue((now) => { const one = now[id]; return one ? { ...now, [id]: { ...one, ...some } } : now })
      // The list keeps status and label numbers, the page their names.
      setRows((now) => now.map((row) => row.id !== id ? row : {
        ...row, ...some,
        status: made.is === 'status' ? made.to : row.status,
        labels: made.is === 'labels' ? made.to : row.labels,
      }))
    }
    switch (made.is) {
      case 'status': {
        const status = data.teams.flatMap((team) => team.statuses).find((one) => one.id === made.to)
        if (status) put({ status: status.name, status_kind: status.kind })
        break
      }
      case 'priority': put({ priority: made.to }); break
      case 'due': put({ due_on: made.to }); break
      case 'project': put({ project: made.to }); break
      case 'labels': put({ labels: made.to.flatMap((one) => choices.labels.filter((label) => label.id === one).map(labelInFull)) }); break
      case 'tell': setTell({ ...tell, [id]: made.to }); break
      case 'end_claim': put({ claim: null }); break
      case 'trash': setRows((now) => now.filter((row) => row.id !== id)); goTo('issues'); break
    }
  }
  const issueFor = (href: string): IssueActions | undefined => {
    const row = rows.find(({ id }) => to.issue(id) === href)
    if (!row) return
    const { id, team } = row
    return {
      issue: issue[id] ?? { ...row, status: statusOf(row, data), labels: data.labels.filter((one) => row.labels.includes(one.id)).map(labelInFull) },
      choices: {
        ...choices,
        statuses: data.teams.find((one) => one.prefix === team)?.statuses ?? [],
        labels: data.labels.filter((one) => one.team === null || one.team === team),
        projects: data.projects.filter((one) => isOfTeam(one, team)),
      },
      tell: tell[id] ?? 'needs_me',
      onChange: (made) => { change(id, made) },
    }
  }
  const say = (id: string, text: string, then: () => void, from: readonly [about: string, name: string] = [id, COMMENT]) => { ask(from[0], `comment ${id} ${text}`, () => { then(); const sent = wait({ is: 'comment', issue: id, says: text }); setSentFrom((now) => ({ ...now, [sent]: from })) }) }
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
          away={isNothing ? null : { since: awayNow.since, look: read(awayNow.look), well: read(awayNow.well) }}
          matters={isNothing ? [] : read(matters)}
          rest={isNothing ? [] : read(rest)}
          part={part}
          onPart={setPart}
          issueOf={(id) => rows.find((row) => row.id === id)}
          onRead={(ids) => { did('read', ids.join()); setReadAt(new Set([...readAt, ...ids])) }}
        />
      )
    },
    issues: () => <Issues around={around} rows={rows} known={data} members={crew} view={view} onView={setView} />,
    issue: () => {
      const one = issue[name]
      const sample = [usualIssue, check, outside, stuck].find((some) => some.issue.id === name)
      if (!one) return <Issues around={around} rows={rows} known={data} members={crew} view={view} onView={setView} />
      return (
        <WithDrafts of={name}>{(writing) => (
          <Issue
            around={around} issue={one} history={sample?.history ?? []} isMore choices={choices} crew={faces} tell={tell[name] ?? 'needs_me'} writing={writing} sending={sendingOf(name)}
            onChange={(made) => { change(name, made) }} onComment={(text, then) => { say(name, text, then) }} proof={proof} onFetch={bring} onOpen={open}
          />
        )}</WithDrafts>
      )
    },
    new: () => (
      <NewIssue
        draft={draft} onChange={setDraft} choices={choices} cancel="#issues" sending={sendingOf('new')}
        onCreate={() => { ask('new', `create ${JSON.stringify([draft.title, draft.status, draft.priority, draft.labels, draft.project, draft.dueOn])}`, () => { const id = wait({ is: 'new', issue: null, says: draft.title }); setFiled({ ...filed, [id]: draft }); setDraft(nextDraft); goTo('issues') }) }}
      />
    ),
    search: () => (
      <Search
        to={to} cancel="#issues" typed={typed} onType={setTyped} crew={faces} days={14}
        found={{ words: typed, hits: words === '' ? [] : finds.filter((hit) => hasWords(`${hit.title} ${hit.snippet}`, words)) }}
      />
    ),
    crew: () => {
      const member = crew.find(({ crew }) => String(crew.id) === name)
      return member
        ? (
          <Agent
            around={around} member={member} saidOf={saidOf} projects={projects} pullHref={({ number }) => `https://example.com/pull/${String(number)}`}
            useDrafts={store.useDrafts} sending={sendingOf(aboutAgent(member.crew.id))} onComment={(id, text, then) => { say(id, text, then, [aboutAgent(member.crew.id), commentOn(id)]) }}
          />
        )
        : <Crew around={around} members={query.has('nobody') ? [] : crew} saidOf={saidOf} projects={projects} useAllDrafts={store.useAllDrafts} write={store.write} />
    },
    settings: () => (
      <Settings
        around={around} name="Somebody’s iPhone" back="#waiting" prefs={prefs} notices={name === 'unasked' ? 'unasked' : name === 'off' ? 'off' : 'on'} kept={3_140_000} macLook={usualLook}
        onChange={(some) => { did('prefs', JSON.stringify(some)); setPrefs({ ...prefs, ...some }) }} onAskIPhone={() => { did('askIPhone') }}
      />
    ),
    waiting: () => <Waiting around={around} asks={asks} checks={checks} crew={faces} knowsAll useAllDrafts={store.useAllDrafts} write={store.write} />,
    thing: () => {
      const thing = asItIs(name)
      return thing ? one(thing) : <WaitingEnd around={around} left={all.length} going={going} />
    },
    through: () => {
      const thing = round[step - 1]
      return thing ? one(asItIs(thing.key) ?? thing) : <WaitingEnd around={around} left={all.length} going={going} />
    },
    both: () => (
      <>
        <Waiting around={around} asks={asks} checks={checks} crew={faces} knowsAll useAllDrafts={store.useAllDrafts} write={store.write} />
        <Both
          issue="TST-14"
          title="agent-a changed the priority before your change came in"
          sub="You changed it at 3:20 PM, without internet."
          theirs={{ icon: <PriorityMark level={theirs.level} size={24} silent />, press: `Keep ${theirs.name}`, note: 'agent-a set it at 3:31 PM', onPress: () => { did('both theirs'); goTo('waiting') } }}
          mine={{ icon: <PriorityMark level={3} size={24} silent />, press: 'Change it to Medium', note: 'Yours, from 3:20 PM', onPress: () => { did('both mine'); goTo('waiting') } }}
          isOpen
          onClose={() => { did('both later'); goTo('waiting') }}
        />
      </>
    ),
    gone: () => <Gone pair="#scan" />,
  }
  return <Phone edges={query.has('real') ? undefined : edges} issueFor={issueFor}>{pages[place ?? '']?.() ?? pages['waiting']?.()}</Phone>
}

/** A film from the gallery, or a picture that is drawn here. Both as bytes of the page's own. */
function proofOf(name: string): string {
  if (name.endsWith('.mov')) {
    // It comes along with the page, as base64. Only the store asks for anything.
    const bytes = Uint8Array.from(atob(film.slice(film.indexOf(',') + 1)), (one) => one.charCodeAt(0))
    return URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
  }
  if (name.endsWith('.pdf')) return URL.createObjectURL(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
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
  if (query.has('real')) return <div className="phone-page">{inside}</div>
  return (
    <div className="phone-list">
      <div className="phone-frame" data-small={isSmall || undefined} style={size}>
        <div className="phone-frame-top" aria-hidden="true" style={{ height: edges.top }}><span>2:47</span><span className="phone-frame-battery" /></div>
        {inside}
        {keyboard > 0 && <div className="phone-frame-keys" aria-hidden="true" style={{ height: keyboard }}>The keyboard</div>}
        {edges.bottom > 0 && <div className="phone-frame-home" aria-hidden="true" />}
      </div>
    </div>
  )
}
