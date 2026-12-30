import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { draftAfter, restAfter, type Draft, type Drafting } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { answerDraft } from '../parts/question.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { checkedSince, IssuePage } from '../screens/issue/issue-page.tsx'
import { checkPlace, placeOf, type IssuePageProps, type MeansChange, type Place, type Saving } from '../screens/issue/props.ts'
import { HowFar } from '../screens/rooms/talk.tsx'
import type { IssueYours } from '../screens/yours/of-issue.ts'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import type { Change } from '../wire/Change.ts'
import type { Flag } from '../wire/Flag.ts'
import type { HistoryLine } from '../wire/HistoryLine.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { CommentView } from '../wire/CommentView.ts'
import { choices, crew, found, samples } from './issue-samples.ts'
import { everybody, pairTalk } from './rooms-samples.ts'
import './issue.css'

// The page of an issue with made-up issues: `gallery.html?only=issue&show=stuck`,
// or `of=stuck` where `show` says something else. What it is
// told to do it does here, and notes it for the tests. `save` says how far a change comes:
// `saving`, `only_here` or `refused`. `off=1`: the server is away. `crew=0`: there is no crew yet.
// `talk=1`: two agents talk about it.
//
// What happens meanwhile, an agent that changes the issue or a server that goes away, comes
// through `window.madeUp`, which is there for the tests.

const from = new URLSearchParams(window.location.search)
const began = Date.now()

/** With `talk=1`: two agents talk about the issue, and whoever has it has read the comment. */
const talked: Partial<IssuePageProps> = {
  talks: [{ ...pairTalk, said: [...pairTalk.said, { id: { message: 45 }, by: 'owner', at: began, text: 'Both of you: write it down on the issue, please.', outside: false }] }],
  talkHref: () => '#talk',
  underComment: ({ author }: CommentView) => author === 'owner' && <HowFar names={[{ who: 'holder', to: 1, state: { read: began - 10 * 60_000 } }]} crew={everybody} issue="TST-14" onCopyLine={() => undefined} />,
}
const refusal = 'agent-a changed the priority just before you. Look at it again.'
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const refused = (sent: string | null): Saving => ({ state: 'refused', sent, says: refusal })
const stays: Record<string, (sent: string | null) => Saving> = {
  saving: (sent) => ({ state: 'saving', sent }),
  only_here: (sent) => ({ state: 'only_here', sent, says: 'Not saved yet. It is kept on this Mac, and saved as soon as Nonlinear answers.' }),
  refused,
}
type How = 'yes' | 'saving' | 'only_here' | 'refused'
const first = from.get('of') ?? from.get('show') ?? 'page'
const timesParam = from.get('times')
const LONG_STATUS = 'Waiting_on_a_very_long_status_name_without_any_spaces_at_all_anywhere_in_it'
const mode = from.get('mode')
const look: Look = { theme: from.get('theme') ?? usualLook.theme, mode: mode === 'dark' ? 'dark' : 'light', font: from.get('font') ?? usualLook.font }

/** What the tests do to the made-up server and to the issue, as somebody else would. */
export interface MadeUp {
  /** Somebody else changes the issue that shows. */
  change: (by: (now: IssueView) => Partial<IssueView>) => void
  /** What the server says to every change from now on. */
  answers: (how: How) => void
  /** Whatever is on its way arrives, and the server takes it. */
  lands: () => void
  /** Whatever is on its way arrives, and the server says no. */
  refuse: () => void
  /** The moment for which "Saved" shows is over. */
  quiet: () => void
  /** Why nothing can be changed now, or `null`: it can. */
  off: (why: string | null) => void
  /** Another one of the made-up issues shows, or with `null` nothing at all. */
  show: (sample: string | null) => void
  /** Another theme, light or dark. */
  look: (theme: string, mode: 'light' | 'dark') => void
  /** The drafts of the issue that shows. */
  drafts: () => Readonly<Record<string, Draft>>
}

export function IssueGallery() {
  const [worn, setWorn] = useState<Look>(look)
  useLook(worn)
  return <OneIssue onLook={setWorn} />
}

interface OneIssueProps {
  onLook?: (look: Look) => void
  /** What stands around the page. Without it that is the gallery's own window. */
  around?: (page: ReactNode) => ReactNode
  /** What the window puts into the page: the chat with an orchestrator. */
  given?: Pick<IssuePageProps, 'ask' | 'panel'>
  /** Hears everything that the page asks for. */
  onCall?: (...call: unknown[]) => void
  /** What makes it one's own. `does` sends it from a place, as far as `save` lets it come. */
  yours?: (tools: YoursTools) => IssueYours
  /** What planning adds to it. It writes into the same drafts. */
  planning?: (writing: Pick<Drafting, 'drafts' | 'write' | 'putAway'>) => IssuePageProps['planning']
  /** Which of the made-up issues it is. */
  sample?: string
}
export interface YoursTools {
  issue: IssueView
  note: (...call: unknown[]) => void
  does: (place: Place, then: () => void, sent?: string | null) => void
  endClaim: () => void
}
const noLook = () => undefined

type Drafts = Readonly<Record<string, Draft>>
const without = <T,>(all: Readonly<Record<string, T>>, name: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([key]) => key !== name))

export function OneIssue({ onLook = noLook, around, given, onCall, yours, planning, sample: begins = samples[first] ? first : 'page' }: OneIssueProps) {
  const [show, setShow] = useState<string | null>(begins)
  const [issues, setIssues] = useState<Record<string, IssueView>>(() => Object.fromEntries(Object.entries(samples).map(([name, { issue }]) => [name, issue])))
  const [flagsOf, setFlagsOf] = useState<Record<string, Flag[]>>(() => Object.fromEntries(Object.entries(samples).map(([name, { flags }]) => [name, flags])))
  /** The agent heard the answer: the event `gallery-agent-hears`. Another one passed on an
      answer of yours: `gallery-answer-passed-on`. */
  const [heard, setHeard] = useState<HistoryLine[]>([])
  /** The drafts of each issue by itself, as the store keeps them. */
  const [draftsOf, setDraftsOf] = useState<Record<string, Drafts>>({})
  const [saving, setSaving] = useState<Record<string, Saving>>({})
  /** What was sent from a place, as the store lists it. Only a question and a check go by it. */
  const [ops, setOps] = useState<Readonly<Record<Place, Op>>>({})
  const [calls, setCalls] = useState<unknown[]>([])
  const [typed, setTyped] = useState('')
  const [off, setOff] = useState<string | undefined>(from.get('off') === null && timesParam !== 'away' ? undefined : AWAY)
  const [timesOpen, setTimesOpen] = useState(timesParam !== null)
  const how = useRef<How>(Object.hasOwn(stays, from.get('save') ?? '') ? (from.get('save') as How) : 'yes')
  /** What is on its way, by its place: what it does once the server takes it. */
  const waiting = useRef(new Map<Place, () => void>())
  const sample = show === null ? undefined : samples[show]
  const issue = show === null ? undefined : issues[show]
  const about = issue?.id ?? ''
  const drafts = draftsOf[about] ?? {}
  const setIssue = (by: (now: IssueView) => Partial<IssueView>) => {
    if (show !== null) setIssues((all) => (all[show] ? { ...all, [show]: { ...all[show], ...by(all[show]) } } : all))
  }
  const setFlags = (by: (now: Flag[]) => Flag[]) => {
    if (show !== null) setFlagsOf((all) => ({ ...all, [show]: by(all[show] ?? []) }))
  }
  const setDrafts = (by: (now: Drafts) => Drafts) => {
    setDraftsOf((all) => ({ ...all, [about]: by(all[about] ?? {}) }))
  }

  const onHears = useEffectEvent(() => {
    setHeard([{ event: 1_000_000, at: Date.now(), by: 'system', by_person: false, issue: about, what: 'ask.told', before: null, after: 'agent-c', can_undo: false, outside: false, step: null, together: 0, undone: false, undone_by: null, why_not: null, imported: false }])
  })
  const onPassedOn = useEffectEvent(() => {
    setIssue((now) => ({ asks: now.asks.map((ask) => ({ ...ask, answer: 'Hand it over', answered_at: Date.now(), reported_by: 'agent-b' })) }))
  })
  const change = useEffectEvent(setIssue)
  const draftsNow = useEffectEvent(() => drafts)
  const wear = useEffectEvent(onLook)
  useEffect(() => {
    window.addEventListener('gallery-agent-hears', onHears)
    window.addEventListener('gallery-answer-passed-on', onPassedOn)
    const madeUp: MadeUp = {
      // This one, `off` and `show` are on the page before the test goes on. Else a key that comes right
      // after a change still finds the page as it was. A test can also write into the page that is just
      // going, or press Enter while the page still thinks that Nonlinear answers.
      change: (by) => {
        flushSync(() => {
          change(by)
        })
      },
      answers: (now) => {
        how.current = now
      },
      lands: () => {
        const all = [...waiting.current.values()]
        waiting.current.clear()
        for (const land of all) land()
      },
      refuse: () => {
        setSaving((now) => Object.fromEntries(Object.entries(now).map(([place, one]) => [place, one.state === 'saving' || one.state === 'only_here' ? refused(one.sent) : one])))
      },
      quiet: () => {
        setSaving((now) => Object.fromEntries(Object.entries(now).filter(([, { state }]) => state !== 'saved')))
      },
      off: (why) => {
        flushSync(() => {
          setOff(why ?? undefined)
        })
      },
      show: (sample) => {
        flushSync(() => {
          setShow(sample)
        })
      },
      look: (theme, mode) => {
        wear({ ...look, theme, mode })
      },
      drafts: () => draftsNow(),
    }
    Object.assign(window, { madeUp })
    return () => {
      window.removeEventListener('gallery-agent-hears', onHears)
      window.removeEventListener('gallery-answer-passed-on', onPassedOn)
    }
  }, [])

  const note = (...call: unknown[]) => {
    onCall?.(...call)
    setCalls((now) => [...now, call.filter((one) => typeof one !== 'function')])
  }
  const noted = (name: string) => (key?: string) => {
    note(name, key)
  }
  /** Does it, unless the page is to show how it looks when that takes long or fails. The
      draft goes as the rule has it: only if it still says what was sent. */
  const does = (place: Place, change?: (now: IssueView) => Partial<IssueView>, then?: () => void, sent: string | null = null) => {
    const land = () => {
      if (change) setIssue(change)
      then?.()
      setSaving((now) => ({ ...now, [place]: { state: 'saved' } }))
    }
    // A newer change of the same place takes the place of the one that waited there.
    waiting.current.delete(place)
    const stay = stays[how.current]
    if (!stay) {
      land()
      return
    }
    waiting.current.set(place, land)
    setSaving((now) => ({ ...now, [place]: stay(sent) }))
  }
  if (!issue || !sample) {
    return (
      <>
        <main className="gallery-one-issue-page" tabIndex={-1}>
          <p>Another page shows meanwhile.</p>
        </main>
        <Toasts />
      </>
    )
  }
  const flags = flagsOf[show ?? ''] ?? []
  const drafting: Pick<Drafting, 'drafts' | 'write' | 'putAway'> = {
    drafts,
    write: (name, text) => {
      setDrafts((now) => ({ ...now, [name]: { from: now[name]?.from ?? '', text } }))
    },
    putAway: (name, sent) => {
      setDrafts((now) => {
        const left = draftAfter(now[name], sent)
        return left ? { ...now, [name]: left } : without(now, name)
      })
    },
  }
  const isLongStatus = timesParam === 'long'
  const effectiveChoices = isLongStatus
    ? {
        ...choices,
        statuses: choices.statuses.map((status) => (status.id === 3 ? { ...status, name: LONG_STATUS } : status)),
      }
    : choices
  const effectiveIssue = isLongStatus ? { ...issue, status: LONG_STATUS } : issue
  const currentStatusId = effectiveChoices.statuses.find(({ name }) => name === effectiveIssue.status)?.id ?? 3
  const defaultEntries: readonly (readonly [number, number])[] = sample.inStatuses ?? [[currentStatusId, 26 * 60 * 60_000]]
  const statusTimesEntries = timesParam === 'empty'
    ? [[currentStatusId, 26 * 60 * 60_000] as const]
    : timesParam === 'loading' || timesParam === 'refused' || timesParam === 'away'
      ? undefined
      : defaultEntries
  const statusTimesProblem = timesParam === 'refused'
    ? 'Couldn’t read the history of this issue.'
    : timesParam === 'away'
      ? 'Nonlinear doesn’t answer.'
      : undefined
  const props: IssuePageProps = {
    ...(from.has('talk') && talked),
    issue: effectiveIssue,
    flags,
    history: [...heard, ...sample.history],
    choices: effectiveChoices,
    crew: from.get('crew') === '0' ? [] : crew,
    owner: 'Owner',
    spent: sample.spent,
    statusTimes: {
      entries: timesOpen ? statusTimesEntries : undefined,
      allStatuses: effectiveChoices.statuses,
      loading: timesOpen && timesParam === 'loading',
      problem: timesOpen ? statusTimesProblem : undefined,
      isOpen: timesOpen,
      onOpenChange: (next) => {
        setTimesOpen(next)
        if (next) note('in_statuses', effectiveIssue.id)
      },
      again: () => {
        note('in_statuses_again', effectiveIssue.id)
      },
    },
    to: {
      issue: (id) => `#${id}`,
      file: (id, version) => `#file-${String(id)}-${String(version ?? 'newest')}`,
      project: '#project',
      history: '#history',
      labels: '#labels',
    },
    off,
    found: found.filter(({ id, title }) => `${id} ${title}`.toLowerCase().includes(typed.toLowerCase())),
    writing: {
      ...drafting,
      saving,
      unsaved: Object.entries(ops).flatMap(([place, op]) => {
        const state = saving[place]?.state
        return state === undefined || state === 'saved' ? [] : [{ op, needsYou: state === 'refused' }]
      }),
      writeOver: (name, text, shown) => {
        setDrafts((now) => ({ ...now, [name]: { from: now[name]?.from ?? shown, text } }))
      },
      takeOut: (name, sent) => {
        setDrafts((now) => {
          const left = restAfter(now[name], sent)
          return left ? { ...now, [name]: left } : without(now, name)
        })
      },
      throwAway: (name) => {
        setDrafts((now) => without(now, name))
      },
      onAgain: (place) => {
        note('again', place)
        if (how.current !== 'yes') return
        waiting.current.get(place)?.()
        waiting.current.delete(place)
      },
      onLeave: (place) => {
        waiting.current.delete(place)
        setSaving((now) => without(now, place))
      },
    },
    onEdit: (change, then) => {
      note('edit', change)
      if (change.field === 'flagged' && how.current === 'yes') setFlags((now) => (change.to ? [...now, 'flagged'] : now.filter((one) => one !== 'flagged')))
      does(change.field, (now) => edited(now, change), then, wordsOf(change))
    },
    onMeans: (change, then) => {
      note('means', change.do === 'show' ? { ...change, file: change.file?.name ?? null } : change)
      const place: Place = change.do === 'add' ? change.place : change.do === 'reword' ? placeOf('line', change.id) : ['show', 'tick', 'untick'].includes(change.do) ? placeOf('tick', change.id) : 'done_means'
      does(place, (now) => ({ done_means: withLines(now, change) }), then, 'text' in change ? change.text : null)
    },
    onAnswer: (id, answer, then) => {
      note('answer', id, answer)
      setOps((now) => ({ ...now, [answerDraft(id)]: { owner: { answer: { ask: id, answer } } } }))
      does(answerDraft(id), (now) => ({ asks: now.asks.map((ask) => (ask.id === id ? { ...ask, answer, answered_at: Date.now() } : ask)) }), then, answer)
    },
    onNotStuck: () => {
      note('not stuck')
      if (how.current === 'yes') setFlags((now) => now.filter((one) => one !== 'stuck'))
      does('not_stuck', () => ({ stuck: null, stuck_at: null, stuck_by: null }))
    },
    onAccept: (text, then) => {
      note('accept', text)
      setOps((now) => ({ ...now, [checkPlace(checkedSince(issue))]: { check: { id: issue.id, pass: true, text } } }))
      does(checkPlace(checkedSince(issue)), () => ({ status: 'Done', status_kind: 'done', finished_at: Date.now() }), then, text)
    },
    onSendBack: (text, then) => {
      note('send back', text)
      setOps((now) => ({ ...now, [checkPlace(checkedSince(issue))]: { check: { id: issue.id, pass: false, text } } }))
      does(checkPlace(checkedSince(issue)), () => ({ status: 'To do', status_kind: 'todo' }), then, text)
    },
    onComment: (body, then) => {
      note('comment', body)
      does(
        'comment',
        ({ comments }) => ({
          comments: [...comments, { id: 100 + comments.length, author: 'owner', kind: 'comment', author_is_person: false, check_mark: null, body, outside: false, at: Date.now(), attachment: null, gone_file: null }],
        }),
        then,
        body,
      )
    },
    onEditComment: (id, before, body, then) => {
      note('edit comment', id, before, body)
      does(placeOf('comment', id), ({ comments }) => ({ comments: comments.map((one) => (one.id === id ? { ...one, body } : one)) }), then, body)
    },
    onTrashComment: (id) => {
      note('trash comment', id)
      does(placeOf('comment', id), ({ comments }) => ({ comments: comments.filter((one) => one.id !== id) }))
    },
    onEndClaim: (whose) => {
      note('end claim', whose)
      does('claim', () => ({ claim: null, status: 'To do', status_kind: 'todo' }))
    },
    onGive: (to, whose) => {
      note('give', to, whose)
      does('claim', () => ({ claim: { crew: to, kind: 'work', since: Date.now(), last_heard: Date.now(), running_quiet: false, ends_at: Date.now() + 30 * 60_000 } }))
    },
    uploads: {
      going: [],
      onAttach: (files) => {
        note('attach', files.map(({ name }) => name))
        does('files')
      },
      onStop: noted('stop'),
      onStopAll: noted('stop all'),
      onAgain: noted('send again'),
      onTakeAway: noted('take the line away'),
    },
    onAddSubIssue: () => {
      note('add a sub-issue')
    },
    onSearch: setTyped,
    onTie: (kind, other) => {
      note('tie', kind, other)
      const mention = kind === 'related' ? issue.named_in.find(({ id }) => id === other) : undefined
      const one = mention ?? found.find(({ id }) => id === other)
      does('ties', ({ links, named_in, named_in_total, related_by_name }) => ({
        links: [...links, { kind, issue: other, title: one?.title ?? '', status: mention?.status ?? 'To do', status_kind: one?.status_kind ?? 'todo', status_outside: false, open: true, outside: one?.outside ?? false }],
        named_in: named_in.filter((line) => line !== mention),
        named_in_total: named_in_total - Number(Boolean(mention)),
        related_by_name: related_by_name - Number(mention?.related === true),
      }))
    },
    onNotRelated: (from) => {
      note('untied', from)
      does('ties', ({ named_in, related_by_name }) => ({
        named_in: named_in.map((line) => line.id === from ? { ...line, related: false } : line),
        related_by_name: related_by_name - 1,
      }))
    },
    onUntie: (link) => {
      note('untie', link.kind, link.issue)
      does('ties', ({ links }) => ({ links: links.filter((one) => one !== link) }))
    },
    onMoveTeam: () => {
      note('move to another team')
    },
    onCopyMarkdown: () => {
      note('copy as Markdown')
    },
    onCopyBranch: () => {
      note('copy the branch')
    },
    onTrash: () => {
      note('trash')
    },
  }
  const tools: YoursTools = {
    issue,
    note,
    does: (place, then, sent = null) => {
      does(place, undefined, then, sent)
    },
    endClaim: () => {
      setIssue(() => ({ claim: null, status: 'To do', status_kind: 'todo' }))
    },
  }
  const whole = { ...props, ...given, planning: planning?.(drafting) }
  const page = yours ? <WithYours props={whole} yours={yours} tools={tools} /> : <IssuePage {...whole} />
  if (around) {
    return (
      <>
        {around(page)}
        {yours && <pre hidden data-testid="calls">{JSON.stringify(calls)}</pre>}
      </>
    )
  }
  return (
    <LinksProvider
      openLink={(address) => {
        toast({ text: `This would open ${address}`, icon: 'link' })
      }}
      issue={() => undefined}
    >
      <div className="gallery-one-issue">
        <nav className="gallery-one-issue-side" aria-label="Made-up issues">
          {Object.entries(samples).map(([name, { name: says }]) => (
            <a key={name} href={`?only=issue&show=${name}&mode=${look.mode}&theme=${look.theme}`} aria-current={name === show || undefined}>
              {says}
            </a>
          ))}
        </nav>
        <main className="gallery-one-issue-page" tabIndex={-1}>
          {page}
        </main>
      </div>
      <Toasts />
      <pre hidden data-testid="calls">
        {JSON.stringify(calls)}
      </pre>
    </LinksProvider>
  )
}

function WithYours({ props, yours, tools }: { props: IssuePageProps; yours: (tools: YoursTools) => IssueYours; tools: YoursTools }) {
  return <IssuePage {...props} yours={yours(tools)} />
}

/** The words of a change, as they were sent. */
const wordsOf = ({ field, to }: Change) => (field === 'touches' ? (to as string[]).join('\n') : typeof to === 'string' ? to : null)

function edited(issue: IssueView, { field, to }: Change): Partial<IssueView> {
  const status = choices.statuses.find(({ id }) => field === 'status' && id === to)
  if (status) return { status: status.name, status_kind: status.kind }
  if (field === 'owners' || field === 'labels') {
    const { add, remove } = to as { add: (string | number)[]; remove: (string | number)[] }
    const name = (one: string | number) => {
      const label = choices.labels.find(({ id }) => id === one)
      return label ? (label.group === null ? label.name : `${label.group} › ${label.name}`) : String(one)
    }
    return { [field]: [...issue[field].filter((one) => !remove.map(name).includes(one)), ...add.map(name)] }
  }
  if (field === 'proof_level') return { own_proof_level: to as string | null }
  return { [field]: to }
}

function withLines({ done_means: lines }: IssueView, change: MeansChange) {
  const unmet = { met_at: null, proof: null, by: null, attachment: null, gone_file: null }
  if (change.do === 'add') return [...lines, { id: 100 + lines.length, text: change.text, ...unmet }]
  const line = lines.find(({ id }) => id === change.id)
  if (!line) return lines
  const others = lines.filter((one) => one !== line)
  if (change.do === 'take_away') return others
  if (change.do === 'move') return [...others.slice(0, change.to), line, ...others.slice(change.to)]
  const now =
    change.do === 'reword'
      ? { ...line, text: change.text, ...(change.stillMet === false && unmet) }
      : change.do === 'untick'
        ? { ...line, ...unmet }
        : { ...line, met_at: Date.now(), by: 'owner', proof: change.do === 'show' && change.text !== '' ? change.text : null }
  return lines.map((one) => (one === line ? now : one))
}
