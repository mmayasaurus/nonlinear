import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSendingTold } from '../screens/panes/sending.tsx'
import { pieceInWords } from '../screens/docs/words.ts'
import { Refused } from '../screens/said/refused.tsx'
import type { SuggestionAnswer } from '../wire/SuggestionAnswer.ts'
import type { SuggestionView } from '../wire/SuggestionView.ts'
import { Ago } from './ago.tsx'
import { Button } from './button.tsx'
import { plainWords, wordsChanged } from './changed.ts'
import { copyText } from './copy-button.tsx'
import type { Drafting } from './drafts.ts'
import { Field } from './field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from './hanging.ts'
import { Words } from './long-words.tsx'
import { Markdown, PageLevels } from './markdown.tsx'
import { Face, NoteBody, type People } from './notes/notes.tsx'
import { whoIs } from './notes/said.ts'
import { useThrowAway } from './thrown-away.ts'
import { YouWereWriting } from './you-were-writing.tsx'
import './suggested.css'

interface SuggestedProps {
  one: SuggestionView
  isOpen: boolean
  onOpen: () => void
  people: People
  useDrafts: (about: string) => Drafting
  /** Shows the passages, where the page itself isn't beside it. */
  showsText?: boolean
  /** Breaks with the reason if nothing was decided or changed. */
  onAnswer: (answer: SuggestionAnswer, why: string | null) => Promise<unknown>
  onReply: (text: string) => Promise<unknown>
  off?: string | undefined
  /** Where the focus goes when this card goes: the next one, or what stands above them. */
  returnTo?: ReturnTo | undefined
  /** Discards a draft, for a page that keeps its Undo when this card goes with the draft. */
  drop?: ((name: string) => void) | undefined
}

const ends = { accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' }
const did = { accepted: 'accepted', declined: 'declined', withdrawn: 'withdrew' }
/** What was done with it before, in its thread. */
const steps: Readonly<Record<string, string>> = { accepted: 'Accepted it.', declined: 'Declined it.', withdrawn: 'Withdrew it.', reopened: 'Opened it again.', edited: 'Edited it. Before that it said:' }

/** What a suggestion is about, in one line. */
export function suggestionInWords({ why, places, changed }: Pick<SuggestionView, 'why' | 'places' | 'changed'>): string {
  const count = Math.max(places.length, changed.length)
  return why || (count === 1 ? 'Changes one passage' : `Changes ${String(count)} passages`)
}

/** One suggestion with its reason, what others said about it, and its three answers. */
export function Suggested({ one, isOpen, onOpen, people, useDrafts, showsText = false, onAnswer, onReply, off, returnTo, drop: given }: SuggestedProps) {
  const { id, revision, author, at, why, places, changed, decided, refused, replies, may_decide: mayDecide } = one
  const writing = useDrafts(`note-${String(id)}`)
  const own = useThrowAway(writing)
  const drop = given ?? own
  const draft = (name: string) => writing.drafts[name]?.text
  const now = changed.length > 0 ? changed.map(({ text }) => text ?? '') : places.map((place) => place.now)
  const edits = now.map((_, i) => `edit-${String(i)}`)
  const isWritten = edits.some((name) => draft(name) !== undefined)
  const [does, setDoes] = useState<'edit' | 'decline' | null>(() => (isWritten ? 'edit' : draft('why') === undefined ? null : 'decline'))
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('answer')
  const reply = stateOf('reply')
  const card = useRef<HTMLElement>(null)
  const doing = useSentIt(isSending)
  const line = useGoesAway<HTMLLIElement>(returnTo, doing.isOwn)
  /** What gets the focus in place of the button that was pressed, once it is there. */
  const next = useRef<'card' | 'form' | null>(null)
  useEffect(() => {
    const to = next.current === 'form' ? card.current?.querySelector<HTMLElement>('.suggested-form :is(input, textarea)') : card.current
    if (next.current === null || !to) return
    next.current = null
    to.focus()
  }, [isOpen, does])
  const open = (form: 'edit' | 'decline') => {
    next.current = 'form'
    setDoes(form)
  }
  /** As they are when an answer comes, and not when it was sent. */
  const drafts = useRef(writing.drafts)
  useLayoutEffect(() => {
    drafts.current = writing.drafts
  })
  const write = (name: string, text: string, from?: string) => {
    doing.typed()
    writing.write(name, text, from)
  }
  /** The words that an edit from here was about. Until the new ones are there, it isn't behind them. */
  const [sentFor, setSentFor] = useState<number | null>(null)
  const isBehind = does === 'edit' && !decided && !isSending && sentFor !== revision
    && edits.some((name, i) => writing.drafts[name] && writing.drafts[name].from.trim() !== now[i]?.trim())
  const answer = (what: SuggestionAnswer, reason: string | null = null, then?: () => void) => {
    doing.sent()
    send('answer', { no: 'The suggestion is still waiting.' }, () => onAnswer(what, reason), () => {
      doing.taken()
      then?.()
    })
  }
  const save = () => {
    const sent = now.map((text, i) => draft(`edit-${String(i)}`) ?? text)
    setSentFor(revision)
    answer({ edit: sent }, null, () => {
      const isDone = edits.every((name, i) => (drafts.current[name]?.text ?? sent[i]) === sent[i])
      for (const [i, name] of edits.entries()) writing.putAway(name, sent[i] ?? '')
      // The form takes the focus along only if it still has it.
      if (isDone) setDoes(null)
    })
  }
  const back = () => {
    setDoes(null)
    card.current?.focus()
  }
  // The last answer stands above already.
  const said = decided ? replies.filter((_, i) => i !== replies.findLastIndex(({ change_ref: step }) => step !== null)) : replies
  const head = { who: author, at, people }
  if (!isOpen) {
    return (
      <li ref={line} tabIndex={-1} className="suggested" data-key={id}>
        <Button look="text" again aria-expanded={false} onPress={() => { next.current = 'card'; onOpen() }}>
          <span className="suggested-closed">
            {/* What one sees is its name. The blanks keep its words apart for VoiceOver. */}
            <Who {...head} />{' '}
            <span><Words>{suggestionInWords(one)}</Words></span>{' '}
            {one.refused && <span className="suggested-changed">This would take a lot out of the page</span>}{' '}
            {changed.length > 0 && <span className="suggested-changed">This part has changed since</span>}
          </span>
        </Button>
      </li>
    )
  }
  return (
    <li ref={line} tabIndex={-1} className="suggested" data-key={id} data-open="">
      <section ref={card} tabIndex={-1} aria-label={`Suggestion by ${whoIs(author)}`}>
        <Who {...head} />
        {changed.length > 0 && <strong className="suggested-changed">This part has changed since</strong>}
        {refused && !decided && <strong className="suggested-changed">This would take a lot out of the page</strong>}
        {isBehind && problem === undefined && <p role="status" className="suggested-changed">This suggestion changed while you were writing. This is its text now.</p>}
        {(does !== 'edit' || isBehind) && changed.map((place, i) => (
          <div key={i} className="suggested-both">
            <small>Current</small>
            <Passage was={null} now={place.now} />
            <small>Suggested</small>
            <Passage was={place.now} now={place.text} shows="new" />
          </div>
        ))}
        {(isBehind || (showsText && does !== 'edit')) && places.map((place, i) => <Passage key={i} {...place} />)}
        {why && <p><Words>{why}</Words></p>}
        {decided && (
          <p className="suggested-end">
            {ends[decided.how]} by <Words>{decided.by === 'owner' ? 'you' : whoIs(decided.by)}</Words> <Ago at={decided.at} />
            {decided.why && <>: <Words>{decided.why}</Words></>}
          </p>
        )}
        {does === 'edit' && !decided && (
          <Form returnTo={() => card.current}>
            {now.map((text, i) => (
              <Field key={i} label={now.length === 1 ? 'Suggested text' : `Suggested text ${String(i + 1)}`} lines={3}
                value={draft(`edit-${String(i)}`) ?? text} onChange={(words) => { write(`edit-${String(i)}`, words, text) }} />
            ))}
            <div className="suggested-acts">
              <Button size="small" off={off} isPending={isSending} onPress={save}>Save changes</Button>
              <Button size="small" look="quiet" onPress={back}>Cancel</Button>
            </div>
          </Form>
        )}
        {does === 'decline' && !decided && (
          <Form returnTo={() => card.current}>
            <Field label="Why? (optional)" value={draft('why') ?? ''} onChange={(words) => { write('why', words) }} />
            <div className="suggested-acts">
              <Button size="small" off={off} isPending={isSending} onPress={() => {
                const reason = draft('why') ?? ''
                answer('decline', reason.trim() || null, () => { writing.putAway('why', reason) })
              }}>Decline</Button>
              <Button size="small" look="quiet" onPress={back}>Cancel</Button>
            </div>
          </Form>
        )}
        {does === null && !decided && (mayDecide ? (
          <Acts returnTo={() => card.current}>
            <Button size="small" off={off ?? (changed.length > 0 ? 'Edit it to fit what the page says now.' : undefined)} isPending={isSending} onPress={() => { answer('accept') }}>Accept</Button>
            <Button size="small" off={off} onPress={() => { open('edit') }}>{isWritten ? 'Continue editing' : 'Edit'}</Button>
            <Button size="small" off={off} onPress={() => { open('decline') }}>Decline</Button>
          </Acts>
        ) : <p>You can’t answer this any more.</p>)}
        {decided && mayDecide && <Acts returnTo={() => card.current}><Button size="small" icon="undo" off={off} isPending={isSending} onPress={() => { answer('undo') }}>Undo</Button></Acts>}
        {problem !== undefined && <Refused what="Nothing was changed.">{problem}</Refused>}
        <YouWereWriting drafts={writing.drafts} write={writing.write} throwAway={writing.throwAway} drop={drop}
          gone={(name) => {
            // The very words that are on their way may be the answer in a moment.
            if (name === 'answer' || isSending) return null
            if (decided) return `${whoIs(decided.by)} ${did[decided.how]} this suggestion${decided.by === 'owner' ? '' : ' while you were writing'}.`
            return name.startsWith('edit-') && !edits.includes(name) ? 'about this suggestion, before it was changed' : null
          }} />
        {said.map(({ id: reply, author: who, at: when, body, change_ref: step }) => (
          <div key={reply} className="suggested-said">
            <Who who={who} at={when} people={people} />
            {step !== null && <p>{steps[step]}</p>}
            {body && <NoteBody note={id} reply={reply} text={body} />}
          </div>
        ))}
        <Field label="Reply" hideLabel placeholder="Reply…" value={draft('answer') ?? ''} onChange={(words) => { write('answer', words) }} />
        {draft('answer')?.trim() && (
          <Acts returnTo={() => card.current}>
            <Button size="small" off={off} isPending={reply.isSending} onPress={() => {
              const text = draft('answer') ?? ''
              send('reply', { no: 'Your reply wasn’t sent.' }, () => onReply(text.trim()), () => { writing.putAway('answer', text) })
            }}>Reply</Button>
            {decided && <>
              <Button size="small" onPress={() => { copyText(draft('answer') ?? '') }}>Copy draft</Button>
              <Button size="small" look="quiet" onPress={() => { drop('answer') }}>Discard my draft</Button>
            </>}
          </Acts>
        )}
        {reply.problem !== undefined && <Refused what="Your reply wasn’t sent.">{reply.problem}</Refused>}
      </section>
    </li>
  )
}

function Who({ who, at, people }: { who: string; at: number; people: People }) {
  return (
    <span className="suggested-who">
      <Face who={who} people={people} size={22} />
      <strong><Words>{whoIs(who)}</Words></strong>{' '}
      <small><Ago at={at} /></small>
    </span>
  )
}

/** It goes with the focus in it once its answer is saved, and the card has the focus then. */
function Form({ children, returnTo }: { children: React.ReactNode; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLDivElement>(returnTo, () => true)
  return <div ref={box} className="suggested-form">{children}</div>
}

/** They go when somebody has answered, here or elsewhere, and the card can stay. */
function Acts({ children, returnTo }: { children: React.ReactNode; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return <div ref={box} className="suggested-acts">{children}</div>
}

/** One passage with what would change in it. A row alone is no table, so only its words are shown. */
export function Passage({ was, now, shows }: { was: string | null; now: string | null; shows?: 'new' }) {
  const text = now ?? ''
  if (!text && !was) return <p className="suggested-none">Nothing stands there.</p>
  if (pieceInWords(text || was || '') === 'row') {
    const runs = wordsChanged(was === null ? plainWords(text) : plainWords(was), plainWords(text)).filter(({ kind }) => !(shows && kind === 'gone'))
    return (
      <p className="page-text">
        {runs.map(({ text: words, kind }, i) => (kind === 'same' ? <Words key={i}>{words}</Words> : kind === 'new'
          ? <mark key={i} className="changed-new"><span className="unseen">added </span><Words>{words}</Words></mark>
          : <del key={i} className="changed-gone"><span className="unseen">removed </span><Words>{words}</Words></del>))}
      </p>
    )
  }
  const places = was === null && !shows ? [] : [{ line: 0, was: was === '' ? null : was, now: text === '' ? null : text, isSuggested: true, ...(shows && { shows }) }]
  return <div className="page-text"><PageLevels value><Markdown text={text} places={places} /></PageLevels></div>
}
