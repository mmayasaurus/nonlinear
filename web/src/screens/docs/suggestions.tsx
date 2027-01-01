import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { PageHref } from '../../parts/markdown.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { MarkedText } from '../../parts/page/changed-text.tsx'
import { Suggested } from '../../parts/suggested.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import type { PageSuggestions } from '../../wire/PageSuggestions.ts'
import type { SuggestionAnswer } from '../../wire/SuggestionAnswer.ts'
import type { SuggestionsAnswered } from '../../wire/SuggestionsAnswered.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem, useSendingTold } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { SideBySide } from './versions.tsx'

/** What waits beside a page and the last `past` that were decided, with how they are answered. The
    page and the Inbox both go by this, so an answer in one place shows in the other. */
export function useSuggestions(page: number, past: number) {
  const store = useStore()
  const say = useSaidHere(true)
  const off = useNotNow()
  const { crew, retired, owner_name: owner } = useBasics()
  const { answer: all, problem } = useAnswer({ suggestions: { of: { page }, past } }, { parts: ['pages', 'notes'] })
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
    reply: (note: number, text: string) => say({ answer_note: { note, text, did: false, change_ref: read([note]).join() || null } }),
  }
}

/** All cards of a page or of one author, of which one is open. */
export function SuggestedCards({ of, list, open, onOpen, showsText, heading }: {
  of: ReturnType<typeof useSuggestions>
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
          // Answered, it has other answers.
          key={`${String(one.id)} ${one.decided?.how ?? ''}`}
          {...{ one, people: of.people, useDrafts: of.useDrafts, off: of.off }}
          isOpen={one.id === open}
          onOpen={() => { onOpen(one.id) }}
          showsText={showsText(one)}
          onAnswer={(answer, why) => of.answer([one.id], answer, why)}
          onReply={(text) => of.reply(one.id, text)}
          returnTo={() => nextTo(i)}
        />
      ))}
    </ul>
  )
}

const MORE = 20

interface PageReviewProps {
  page: number
  isShown: boolean
  /** Why the marks can't be shown now. */
  off?: string | undefined
  onShow: (isShown: boolean) => void
  pages?: PageHref | undefined
  returnTo: ReturnTo
}

/** Above the text of a page: how many suggestions wait. Shown, they stand in the text, with a card for
    each beside it. The text can only be read then, because the words that would go are in it too. */
export function PageReview({ page, isShown, off: cant, onShow, pages, returnTo }: PageReviewProps) {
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
  return (
    <section ref={box} className="docs-suggestions" aria-label="Suggestions" tabIndex={-1}>
      <div className="docs-suggestions-bar">
        <strong ref={head} role="status" tabIndex={-1}>{waiting.length === 0 ? 'No suggestions waiting' : counted(waiting.length, 'suggestion')}</strong>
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
      </div>
      <Problem>{stateOf('accept').problem ?? stateOf('decline').problem ?? problem}</Problem>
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
            <SuggestedCards {...{ of, list: waiting, open: open?.id ?? null, onOpen: setChosen }} heading={() => head.current}
              // Of two about the same words only the first one stands in the text.
              showsText={({ id, sections }) => sections.length === 0 && !marks.some(({ suggestion }) => suggestion === id)} />
            {past > 0 && <SuggestedCards {...{ of, list: all.past, open: open?.id ?? null, onOpen: setChosen }} heading={() => head.current} showsText={() => true} />}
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

/** In the Inbox: what one agent suggests for one page, with the same answers. */
export function SuggestedInInbox({ page, by }: { page: number; by: string | null }) {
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
      <SuggestedCards {...{ of, list, open: open?.id ?? null, onOpen: setChosen }} heading={() => box.current} showsText={() => true} />
    </div>
  )
}
