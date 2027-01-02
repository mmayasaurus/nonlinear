import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { PageHref } from '../../parts/markdown.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { MarkedText } from '../../parts/page/changed-text.tsx'
import { Suggested } from '../../parts/suggested.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { toast } from '../../parts/toast.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import type { GoesBy } from '../../store/store.ts'
import type { PageSuggestions } from '../../wire/PageSuggestions.ts'
import type { SuggestionAnswer } from '../../wire/SuggestionAnswer.ts'
import type { SuggestionsAnswered } from '../../wire/SuggestionsAnswered.ts'
import type { SuggestionView } from '../../wire/SuggestionView.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem, useSendingTold } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { SideBySide } from './versions.tsx'

const goesBy = { parts: ['pages', 'notes'] } as const satisfies GoesBy

/** What waits beside a page and the last `past` that were decided, with how they are answered. The
    page and the Inbox both go by this, so an answer in one place shows in the other. */
export function useSuggestions(page: number, past: number) {
  const store = useStore()
  const say = useSaidHere(true)
  const off = useNotNow()
  const { crew, retired, owner_name: owner } = useBasics()
  const { answer: all, problem } = useAnswer({ suggestions: { of: { page }, past } }, goesBy)
  const people: People = { owner: owner ?? 'You', crew: [...crew, ...retired] }
  /** Which words of these stood here. Only those are answered. */
  const read = (ids: readonly number[]) => ids.flatMap((id) => [...all?.waiting ?? [], ...all?.past ?? []].find((one) => one.id === id)?.revision ?? [])
  const send = (ids: readonly number[], answer: SuggestionAnswer, why: string | null) =>
    say({ answer_suggestions: { ids: [...ids], answer, why, version: all?.version ?? null, revisions: read(ids) } })
  const tell = ({ done, skipped }: SuggestionsAnswered, answer: SuggestionAnswer, data: number) => {
    const stays = skipped.length === 0 ? undefined
      : skipped.some(({ reason }) => reason === 'stale') ? 'The page changed meanwhile. Look again, then decide.'
        : done.length === 0 && skipped.every(({ reason }) => reason === 'edited') ? `${skipped.length === 1 ? 'This suggestion was' : 'These suggestions were'} edited meanwhile. Read the new text, then decide.`
          : `${counted(skipped.length, 'suggestion')} still ${skipped.length === 1 ? 'waits' : 'wait'}, because its text or the page has changed or somebody has answered.`
    if (done.length === 0) {
      // Whoever sent it says so where it was sent, and keeps what was written.
      if (stays) throw new Error(stays)
      return
    }
    if (typeof answer === 'object') return
    const what = { accept: 'Accepted', decline: 'Declined', withdraw: 'Withdrew', undo: 'Reopened' }[answer]
    toast({
      text: `${what} ${counted(done.length, 'suggestion')}`,
      ...(stays && { note: stays }),
      ...(answer !== 'undo' && { action: { name: 'Undo', icon: 'undo', onPress: () => {
        // After going back to a backup these numbers are of something else.
        if (data !== store.whichData()) return
        send(done.toReversed(), 'undo', null).catch((why: unknown) => {
          toast({ text: 'The answer wasn’t undone.', note: why instanceof Error ? why.message : String(why), wrong: true })
        })
      } } }),
    })
  }
  return {
    all, problem, people, off, useDrafts,
    answer: async (ids: readonly number[], answer: SuggestionAnswer, why: string | null = null) => {
      const data = store.whichData()
      const said = await send(ids, answer, why)
      tell(said, answer, data)
    },
    reply: ({ id, revision }: Pick<SuggestionView, 'id' | 'revision'>, text: string) => say({ answer_note: { note: id, text, did: false, change_ref: String(revision) } }),
  }
}

const byId = (one: SuggestionView, other: SuggestionView) => one.id - other.id

/** The suggestions of a page, or of one author there, that somebody has answered while there are still
    unsent words about them: an edit, a reason or a reply. Their cards stay with these words until
    they are sent or discarded. For a part that is always there, because the Undo of "Discard my draft"
    goes with it. */
function useUnsent(page: number, by?: string | null) {
  const store = useStore()
  const drafts = useAllDrafts().flatMap(({ about, name, from, text }) =>
    (/^note-\d+$/.test(about) && /^(answer|why|edit-\d+)$/.test(name) ? [{ id: Number(about.slice(5)), key: `${about} ${name}`, from, text }] : []))
  const [had, setHad] = useState<readonly number[]>([])
  // Whoever empties the field to begin anew is still writing in it.
  const ids = [...new Set(drafts.flatMap(({ id, text }) => (text.trim() !== '' || had.includes(id) ? [id] : [])))].sort((a, b) => a - b)
  if (ids.join() !== had.join()) setHad(ids)
  const { answer: now } = useAnswer(ids.length > 0 ? { suggestions: { of: { page }, past: 0 } } : undefined, goesBy)
  const { answer: every } = useAnswer(ids.length > 0 && now && now.past_total > 0 ? { suggestions: { of: { page }, past: now.past_total } } : undefined, goesBy)
  // Until it is there who answered, a card stays as it was, with the focus in it.
  const [known, setKnown] = useState<{ now?: PageSuggestions; every?: PageSuggestions; all: readonly SuggestionView[] }>({ all: [] })
  if ((now && now !== known.now) || (every && every !== known.every)) {
    const fresh = [...now?.waiting ?? [], ...every?.past ?? []].filter(({ id }) => ids.includes(id))
    setKnown({ ...(now && { now }), ...(every && { every }), all: [...fresh, ...known.all.filter(({ id }) => ids.includes(id) && !fresh.some((one) => one.id === id))] })
  }
  const kept = (every?.past ?? known.all).filter(({ id, author }) =>
    ids.includes(id) && !now?.waiting.some((one) => one.id === id) && (by === undefined || author === by)).toSorted(byId)
  const placeOf = (key: string) => key.split(' ') as [about: string, name: string]
  const drop = useThrowAway({
    drafts: Object.fromEntries(drafts.map(({ key, from, text }) => [key, { from, text }])),
    write: (key, text, from) => { store.write(...placeOf(key), text, from) },
    throwAway: (key) => { store.write(...placeOf(key), null) },
  })
  return { kept, drop: (id: number, name: string) => { drop(`note-${String(id)} ${name}`) } }
}

/** All cards of a page or of one author, of which one is open. */
export function SuggestedCards({ of, unsent, list, open, onOpen, showsText, heading }: {
  of: ReturnType<typeof useSuggestions>
  /** These are open, too: a closed card would hide the words in it. */
  unsent: ReturnType<typeof useUnsent>
  list: PageSuggestions['waiting']
  open: number | null
  onOpen: (id: number) => void
  /** Where its words aren't in the text beside it. */
  showsText: (one: PageSuggestions['waiting'][number]) => boolean
  /** Gets the focus when the last card goes. */
  heading: ReturnTo
}) {
  const lines = useRef<HTMLUListElement>(null)
  /** The card after this one, or else the one before. */
  const nextTo = (at: number) => {
    for (const { id } of [...list.slice(at + 1), ...list.slice(0, at).reverse()]) {
      const line = lines.current?.querySelector<HTMLElement>(`[data-key="${String(id)}"]`)
      if (line) return line.dataset['open'] === undefined ? line : line.querySelector<HTMLElement>('section')
    }
    return heading()
  }
  return (
    <ul ref={lines} className="suggested-list">
      {list.map((one, i) => (
        <Suggested
          key={one.id}
          {...{ one, people: of.people, useDrafts: of.useDrafts, off: of.off }}
          isOpen={one.id === open || unsent.kept.some(({ id }) => id === one.id)}
          onOpen={() => { onOpen(one.id) }}
          showsText={showsText(one)}
          onAnswer={(answer, why) => of.answer([one.id], answer, why)}
          onReply={(text) => of.reply(one, text)}
          {...(one.decided && { drop: (name: string) => { unsent.drop(one.id, name) } })}
          returnTo={() => nextTo(i)}
        />
      ))}
    </ul>
  )
}

const MORE = 20

interface PageReviewProps {
  page: number
  /** So many suggestions wait. */
  waiting: number
  isShown: boolean
  /** Why the marks can't be shown now. */
  off?: string | undefined
  onShow: (isShown: boolean) => void
  pages?: PageHref | undefined
  returnTo: ReturnTo
}

/** What agents suggest for a page. It is always there, and shows nothing as long as there is nothing:
    what was being written about a suggestion is still there when the last one was answered. */
export function PageReview(props: PageReviewProps) {
  const unsent = useUnsent(props.page)
  if (props.waiting === 0 && !props.isShown && unsent.kept.length === 0) return null
  return <Review {...props} unsent={unsent} />
}

/** Above the text of a page: how many suggestions wait. Shown, they stand in the text, with a card for
    each beside it. The text can only be read then, because the words that would go are in it too. */
function Review({ page, waiting: count, isShown, off: cant, onShow, pages, returnTo, unsent }: PageReviewProps & { unsent: ReturnType<typeof useUnsent> }) {
  const [past, setPast] = useState(0)
  const of = useSuggestions(page, isShown ? past : 0)
  const { all, problem, off } = of
  const [chosen, setChosen] = useState<number | null>(null)
  const { send, stateOf } = useSendingTold()
  const box = useGoesAway<HTMLElement>(returnTo)
  const head = useRef<HTMLElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const waiting = all?.waiting ?? []
  const open = [...waiting, ...(all?.past ?? [])].find(({ id }) => id === chosen) ?? waiting[0]
  const marks = all?.marks ?? []
  // None is said only once the page and this answer agree. Until then the page knows how many.
  const says = waiting.length > 0 || count > 0 ? counted(waiting.length || count, 'suggestion')
    : all && problem === undefined ? 'No suggestions waiting' : problem === undefined ? 'Loading suggestions…' : 'Suggestions'
  const show = useEffectEvent((id: number) => {
    const place = marks.findIndex(({ suggestion }) => suggestion === id)
    text.current?.querySelector(`[data-changed="${String(place + 1)}"]`)?.scrollIntoView({ block: 'nearest' })
  })
  useEffect(() => {
    if (chosen !== null) show(chosen)
  }, [chosen])
  // What takes a lot out or rewrites most of the page is accepted by itself, once somebody has seen it.
  const small = waiting.filter(({ refused, sections }) => !refused && sections.length === 0)
  const every = (answer: 'accept' | 'decline') => {
    const these = answer === 'accept' ? small : waiting
    send(answer, { no: 'The suggestions are still waiting.' }, () => of.answer(these.map(({ id }) => id), answer))
  }
  const isSending = stateOf('accept').isSending || stateOf('decline').isSending
  /** The same card can go on above the text, once nothing waits beside it any more. */
  const heading = () => head.current ?? box.current?.querySelector<HTMLElement>('.suggested > section')
  return (
    <section ref={box} className="docs-suggestions" aria-label="Suggestions" tabIndex={-1}>
      {(count > 0 || isShown) && <div className="docs-suggestions-bar">
        <strong ref={head} role="status" tabIndex={-1}>{says}</strong>
        {isShown && waiting.length > 0 && <>
          {waiting.length > 1 && <Button size="small" again onPress={() => {
            const at = waiting.findIndex(({ id }) => id === open?.id)
            setChosen(waiting[(at + 1) % waiting.length]?.id ?? null)
          }}>Next</Button>}
          <Button size="small" off={off ?? (small.length === 0 ? 'Review this one by itself.' : undefined)} isPending={stateOf('accept').isSending} isDisabled={isSending} onPress={() => { every('accept') }}>Accept all</Button>
          <Button size="small" off={off} isPending={stateOf('decline').isSending} isDisabled={isSending} onPress={() => { every('decline') }}>Decline all</Button>
        </>}
        <span className="docs-suggestions-show">
          <Button look="quiet" size="small" again off={isShown ? undefined : cant} onPress={() => { onShow(!isShown) }}>{isShown ? 'Hide suggestions' : 'Show suggestions'}</Button>
        </span>
      </div>}
      <Problem>{stateOf('accept').problem ?? stateOf('decline').problem ?? problem}</Problem>
      {!isShown && unsent.kept.length > 0 && <SuggestedCards {...{ of, unsent, heading, list: unsent.kept, open: null, onOpen: setChosen }} showsText={() => true} />}
      {isShown && all && (
        <div className="docs-suggestions-both">
          <div ref={text} className="page-text">
            {open && open.sections.length > 0 ? (
              <div className="docs-stretches">
                <div className="docs-versions-head"><div><strong>Current</strong></div><div><strong>Suggested</strong></div></div>
                {open.sections.map((section, i) => <SideBySide key={i} {...section} sides={['Current', 'Suggested']} ownerName="" faceOf={() => null} pages={pages} />)}
              </div>
            ) : (
              <MarkedText text={all.text} places={marks.map(({ line, was, now }) => ({ line, was, now, isSuggested: true }))} pages={pages}>{() => null}</MarkedText>
            )}
          </div>
          <aside aria-label="Suggested changes">
            <SuggestedCards {...{ of, unsent, heading, open: open?.id ?? null, onOpen: setChosen }}
              list={[...waiting, ...unsent.kept.filter(({ id }) => past === 0 || !all.past.some((one) => one.id === id))].toSorted(byId)}
              // Of two about the same words only the first one stands in the text.
              showsText={({ id, sections, decided }) => decided !== null || sections.length === 0 && !marks.some(({ suggestion }) => suggestion === id)} />
            {past > 0 && <SuggestedCards {...{ of, unsent, heading, list: all.past, open: open?.id ?? null, onOpen: setChosen }} showsText={() => true} />}
            {all.past_total > Math.min(past, all.past.length) && (
              <Button look="text" again onPress={() => { setPast(past + MORE) }}>
                {past === 0 ? `Past suggestions (${String(all.past_total)})` : `Show ${String(Math.min(MORE, all.past_total - all.past.length))} more`}
              </Button>
            )}
          </aside>
        </div>
      )}
    </section>
  )
}

interface InInboxProps {
  page: number
  by: string | null
  /** Its line isn't there any more. Only what was being written still shows. */
  isGone?: boolean
}

/** In the Inbox: what one agent suggests for one page, with the same answers. */
export function SuggestedInInbox({ page, by, isGone = false }: InInboxProps) {
  const unsent = useUnsent(page, by)
  return isGone && unsent.kept.length === 0 ? null : <OfOne {...{ page, by, unsent }} />
}

function OfOne({ page, by, unsent }: InInboxProps & { unsent: ReturnType<typeof useUnsent> }) {
  const of = useSuggestions(page, 0)
  const [chosen, setChosen] = useState<number | null>(null)
  const list = of.all?.waiting.filter(({ author }) => author === by) ?? []
  const open = list.find(({ id }) => id === chosen) ?? list[0]
  // With the last one its line of the Inbox goes too.
  const box = useGoesAway<HTMLDivElement>()
  return (
    <div ref={box} className="docs-suggestions-inbox" role="group" aria-label="Suggestions" tabIndex={-1}>
      {list.length > 1 && <p className="opened-note"><Words>Nothing changes until you accept.</Words></p>}
      <Problem>{of.problem}</Problem>
      <SuggestedCards {...{ of, unsent, list: [...list, ...unsent.kept].toSorted(byId), open: open?.id ?? null, onOpen: setChosen }} heading={() => box.current} showsText={() => true} />
    </div>
  )
}
