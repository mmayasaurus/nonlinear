import { useRef, useState, type ReactElement } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { sendKeyCaps, sendKeyHint, sendsHere } from '../../keys.ts'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useSendGuard, useSendWith } from '../../parts/send-with.ts'
import { caretAtEnd } from '../issue/facts.tsx'
import { FoundLine, foundMark } from '../issue/found-line.tsx'
import { readerOf } from './filed.tsx'
import type { ShownProps } from './shown.tsx'
import { awayDays, isGone, missing, QUESTION, WHY } from './sort.ts'
import { AskWhatIsMissing } from './take.tsx'
import { hasGiven, TAKE, takingIn, textOfTaking, type Taking } from './taking.ts'

/** A team can hide both statuses that an issue could go to from here. */
const NOWHERE = 'This team shows neither To do nor Backlog. Show one of them in the settings of the team.'

/** What is open for an answer. `day`: the calendar behind "Pick a day…". */
type Asking = 'take' | 'decline' | 'duplicate' | 'away' | 'day' | 'back'

/** The five answers. Three of them and "Take it" have a key, which means what is open. */
export function Answers(props: ShownProps) {
  const { issue, team, today, refused, settings, returnTo, rests, off, found, onSearch, onAnswer, useKeys, useDrafts, hrefOf, known, types } = props
  const { id } = issue
  const writing = useDrafts(id)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [typed, setTyped] = useState('')
  const takeButton = useRef<HTMLButtonElement>(null)
  const awayButton = useRef<HTMLButtonElement>(null)
  const declineButton = useRef<HTMLButtonElement>(null)
  const sameButton = useRef<HTMLButtonElement>(null)
  const askButton = useRef<HTMLButtonElement>(null)
  // Whatever closes gives the focus to its button, if nothing had it before. With the issue the
  // button is gone, too.
  /** What opens for an answer, and what closes it. */
  const opens = (what: Asking) => ({
    isOpen: asking === what,
    onOpenChange: (isOpen: boolean) => {
      if (isOpen) ask(what)
      else setAsking((now) => (now === what ? null : now))
    },
  })
  /** Whether it was put away when the days were opened. Somebody can do it meanwhile. */
  const [seenAway, setSeenAway] = useState(issue.away)
  const ask = (what: Asking) => {
    if (what === 'duplicate') {
      setTyped('')
      onSearch?.('')
    }
    if (what === 'away' || what === 'back') setSeenAway(issue.away)
    setAsking(what)
  }

  const ways = team.statuses.filter(({ kind, hidden }) => !hidden && (kind === 'todo' || kind === 'backlog'))
  const { [TAKE]: begun } = writing.drafts
  const taking = takingIn(begun?.text)
  const choose = (now: Taking) => {
    const text = textOfTaking(now)
    if (text === null) writing.throwAway(TAKE)
    else writing.write(TAKE, text)
  }
  /** Once the server has the answer. Only where it goes means nothing after that. */
  const isOver = (then?: () => void) => () => {
    then?.()
    if (begun && !hasGiven(taking)) writing.putAway(TAKE, begun.text)
  }
  /** The same for an answer that ends the waiting: what was chosen for "Take it" is over with it. */
  const isAnswered = (then?: () => void) => () => {
    then?.()
    if (begun) writing.putAway(TAKE, begun.text)
  }
  const usual = ways.find(({ kind }) => kind === 'todo') ?? ways[0]
  const to = ways.find((one) => one.name === taking.to) ?? usual
  const take = () => {
    if (!to) return
    // Only the way to To do asks. What waits in the backlog needn't be complete.
    // What was chosen for it before is shown first: it goes along.
    if (to.kind === 'todo' && (missing(issue, settings.needs).length > 0 || hasGiven(taking))) setAsking('take')
    else onAnswer({ take: { to: to.name } }, isAnswered())
  }

  useKeys(
    () => 'triage',
    (does) => {
      if (off !== undefined) return false
      if (does !== 'take' && does !== 'decline' && does !== 'duplicate' && does !== 'put-away') return false
      // Nobody can have seen yet what this key would be for.
      if (rests()) return true
      if (does === 'take') take()
      else ask(does === 'put-away' ? 'away' : does)
      return true
    },
  )

  const putAway = (until: string | null) => {
    onAnswer({ put_away: { until } }, isOver(), [], seenAway)
  }
  const isSaving = isGone(props.sent[id])
  const reader = readerOf(issue)
  const isWritten = (name: string) => textOf(writing, name).trim() !== ''
  const similar = (found ?? []).filter((one) => one.id !== id)
  return (
    <>
      <div role="group" aria-label="Your answer" className="triage-answers">
        <Button ref={takeButton} look="primary" keys="1" off={off ?? (to ? undefined : NOWHERE)} onPress={take}>Take it</Button>
        <Say
          {...opens('decline')}
          title={`Why not ${id}?`}
          field="Why not"
          name={WHY}
          writing={writing}
          off={off}
          isSaving={isSaving}
          returnTo={() => declineButton.current ?? returnTo()}
          hint={reader === null ? 'The reason stays on the issue.' : `${reader} reads this at its next step.`}
          act="Decline it"
          button={<Button ref={declineButton} keys="2" off={off}>{isWritten(WHY) ? 'Go on declining…' : 'Decline…'}</Button>}
          onSay={(why, then) => {
            onAnswer({ decline: { why } }, isAnswered(then))
          }}
        />
        <Menu
          {...opens('duplicate')}
          label={`${id} is the same as`}
          side="top start"
          width={470}
          returnTo={() => sameButton.current ?? returnTo()}
          button={<Button ref={sameButton} keys="3" off={off}>Duplicate…</Button>}
          search="Number or words"
          onSearch={(now) => {
            setTyped(now)
            onSearch?.(now)
          }}
          filter={false}
          nothing={found === null ? 'Searching…' : 'No issue has this number or these words.'}
          foot="Its text and its files stay, and the two link to each other."
        >
          {similar.length > 0 && (
            <MenuSection {...(typed.trim() === '' ? { title: 'Most similar' } : { label: 'What was found' })}>
              {similar.map((one) => (
                <MenuItem
                  key={one.id}
                  text={`${one.id} ${one.title}`}
                  icon={foundMark(one)}
                  onAction={() => {
                    onAnswer({ duplicate: { of: one.id } }, isAnswered())
                  }}
                >
                  <FoundLine issue={one} typed={typed} />
                </MenuItem>
              ))}
            </MenuSection>
          )}
        </Menu>
        <Menu
          {...opens('away')}
          label={`Put ${id} away until`}
          side="top start"
          width={310}
          returnTo={() => awayButton.current ?? returnTo()}
          button={<Button ref={awayButton} keys="H" off={off}>Put away…</Button>}
          foot="It comes back that day, or as soon as somebody writes something on it."
        >
          {awayDays(today).map(({ name, day }) => (
            <MenuItem
              key={name}
              text={name}
              icon="calendar"
              right={dayInWords(day, today, 'plain')}
              onAction={() => {
                putAway(day)
              }}
            >
              {name}
            </MenuItem>
          ))}
          <MenuItem
            icon="calendar"
            onAction={() => {
              setAsking('day')
            }}
          >
            Pick a day…
          </MenuItem>
          <MenuItem
            icon="away"
            onAction={() => {
              putAway(null)
            }}
          >
            No end
          </MenuItem>
        </Menu>
        <Say
          {...opens('back')}
          title={`What do you want to know about ${id}?`}
          field="Your question"
          name={QUESTION}
          writing={writing}
          off={off}
          isSaving={isSaving}
          returnTo={() => askButton.current ?? returnTo()}
          hint={`${reader === null ? 'It is kept on the issue as a comment.' : `${reader} hears it at its next step.`} Until you take it or decline it, it stays in Triage.`}
          act={reader === null ? 'Ask' : `Ask ${reader}`}
          button={<Button ref={askButton} off={off}>{isWritten(QUESTION) ? 'Go on asking…' : 'Ask back…'}</Button>}
          onSay={(question, then) => {
            onAnswer({ ask_back: { question } }, isOver(then), [], seenAway)
          }}
        />
      </div>
      <DayPick
        {...opens('day')}
        label={`Put ${id} away until`}
        side="top start"
        today={today}
        isLater
        none="No end"
        value={issue.away ? issue.away.until : undefined}
        anchor={awayButton}
        returnTo={() => awayButton.current ?? returnTo()}
        onChange={(until) => {
          if (off === undefined) putAway(until)
        }}
      />
      {to && (
        <AskWhatIsMissing
          {...{ issue, team, known, types, hrefOf, off }}
          needs={settings.needs}
          taking={taking}
          onChoose={choose}
          to={to.name}
          anchor={takeButton}
          isOpen={asking === 'take'}
          returnTo={() => takeButton.current ?? returnTo()}
          onClose={() => {
            opens('take').onOpenChange(false)
          }}
          onTake={(changes) => {
            onAnswer({ take: { to: to.name } }, isAnswered(), changes)
          }}
        />
      )}
      <Refused what="Your answer didn’t get there." isKept={isWritten(WHY) || isWritten(QUESTION)}>{refused}</Refused>
      {to && (
        <div className="triage-to">
          If you take it, it goes to
          <Picker
            label="Where it goes"
            none="To do"
            caret
            width={300}
            off={off}
            choices={ways.map((one) => ({
              id: one.id,
              name: one.name,
              icon: <StatusMark kind={one.kind} size={15} silent />,
              note: one.kind === 'todo' ? 'An agent can begin on it' : 'Not now, maybe later',
            }))}
            foot="The next one is open at once."
            value={to.id}
            onChange={(picked) => {
              const now = ways.find((one) => one.id === picked)
              if (now) choose({ ...taking, to: now === usual ? null : now.name })
            }}
          />
          {to.kind === 'todo' ? 'and an agent can begin on it.' : 'and no agent begins on it yet.'}
          {taking.to !== null && taking.to !== to.name && <strong><Words>{`You chose ${taking.to}, which this team doesn’t show any more.`}</Words></strong>}
        </div>
      )}
    </>
  )
}

interface SayProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  title: string
  /** What the field is called. */
  field: string
  /** The name of its draft. */
  name: string
  writing: Drafting
  off: string | undefined
  isSaving: boolean
  returnTo: ReturnTo
  hint: string
  /** What the button that sends it says. */
  act: string
  button: ReactElement
  onSay: (words: string, then: () => void) => unknown
}

/** An answer in words. They are a draft until the server has them: "Cancel" and Esc only close
    the window. */
function Say({ title, field, name, writing, off, isSaving, hint, act, onSay, ...hung }: SayProps) {
  const sendWith = useSendWith()
  const text = textOf(writing, name)
  const isNothing = text.trim() === ''
  const guard = useSendGuard(isSaving)
  const say = () => {
    if (off !== undefined || isSaving || isNothing) return
    guard.run(() =>
      onSay(text.trim(), () => {
        writing.putAway(name, text)
      }),
    )
  }
  return (
    <FieldAsk
      {...hung}
      title={title}
      side="top start"
      width={400}
      answers={(close) => (
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={isNothing} off={off} keys={sendKeyCaps(sendWith)} onPress={say}><Words>{act}</Words></Button>
        </>
      )}
    >
      <div
        className="triage-say"
        onKeyDown={(event) => {
          if (!sendsHere(event, sendWith)) return
          event.preventDefault()
          if (!event.repeat) say()
        }}
      >
        <Field
          label={field}
          hideLabel
          lines={2}
          autoFocus
          inputRef={caretAtEnd}
          value={text}
          hint={<><Words>{hint}</Words> {sendKeyHint(sendWith)}</>}
          onChange={(now) => {
            writing.write(name, now)
          }}
        />
      </div>
    </FieldAsk>
  )
}
