import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import { Icon } from '../icons/icon.tsx'
import { Logo } from '../icons/marks.tsx'
import { Button } from '../parts/button.tsx'
import { restKeys } from '../parts/hanging.ts'
import { Words } from '../parts/long-words.tsx'
import { AskAgent } from './ask-agent.tsx'
import { BeforePage } from './before-page.tsx'
import { DonePage } from './done-page.tsx'
import { HalfPage } from './half-page.tsx'
import { atTheEnd, howIs, inTheMiddle, isDone, nameOf, pageAfter, pageNow } from './how.ts'
import { Goes, headHere, howWords, HowMark, Pill, Say } from './pieces.tsx'
import { Explains, type WalkProps } from './props.ts'
import { Sheet } from './sheet.tsx'
import { StepPage } from './step-page.tsx'
import './walk.css'

/** The one part for whatever gets connected: it leads there step by step, looks whether each step
    worked, and says what to try if it didn't. It fills what it stands in.

    It keeps nothing itself but which words are folded. What is done, typed and picked comes from
    whoever uses it, and goes there with each press. */
export function Walk({ page: asked, stopped: askedAt, ...given }: WalkProps) {
  const props: WalkProps = { ...given, ...pageNow(given.walk, asked, askedAt, given) }
  const { walk, page, onPage, explains = [], asking, onCopy, off } = props
  const { steps } = walk
  const box = useRef<HTMLDivElement>(null)
  const middle = inTheMiddle(walk)
  const step = page.on === 'step' ? steps.find(({ id }) => id === page.step) : undefined
  const here = page.on === 'half' ? steps.find(({ id }) => id === props.stopped?.step) : page.on === 'done' ? steps.find((one) => !isDone(howIs(one, props))) : step
  // The last page is another one as soon as something in it doesn't work any more: other words, and
  // other buttons at the same places.
  const broken = page.on === 'done' ? middle.find((one) => !isDone(howIs(one, props))) : undefined
  const name = step ? `step ${step.id}` : broken ? `done, but ${broken.id} ${howIs(broken, props)}` : page.on

  // A step that has worked goes on to the next one by itself, and so does the sheet to its end.
  // Only at the moment in which that happens: whoever goes back to it wants to read it.
  const isIn = step ? isDone(howIs(step, props)) : page.on === 'sheet' && middle.every((one) => isDone(howIs(one, props)))
  const before = useRef({ name, isIn })
  const goOn = useEffectEvent(() => {
    // Somebody is reading an answer beside it, or writing a question. Or they are in a field of this
    // very step, and the rest of a word would go nowhere. Then there is a button that goes on.
    if (asking || isInAField()) return
    // Nobody pressed anything for that if a look has found it. Then a key that was meant for this
    // step mustn't press something of the next one.
    if (!step || 'looks' in step.check) restKeys()
    onPage(step ? pageAfter(walk, step.id) : { on: 'done' })
  })
  useEffect(() => {
    const was = before.current
    before.current = { name, isIn }
    if (was.name === name && !was.isIn && isIn) goOn()
  }, [name, isIn])

  // What was kept named a step that is gone. Whoever keeps it learns where it goes on, or the page
  // would move on under somebody's hand with each step that is done.
  const goesOnAt = useEffectEvent(() => {
    if (page !== asked) onPage(page)
  })
  useEffect(() => { goesOnAt() }, [asked])

  // Another page is read out: its head gets the focus. Not when the walk opens: whoever opened it
  // sees to that. And never from somebody who is in the chat or outside of the walk, such as in a
  // field there or in a question over the page: the rest of a word would go nowhere.
  const shown = useRef({ name, on: page.on })
  useLayoutEffect(() => {
    const was = shown.current
    shown.current = { name, on: page.on }
    if (was.name === name || !box.current || isElsewhere(box.current)) return
    // Only a look changes the last page into its other one: nobody pressed anything.
    if (was.on === 'done' && page.on === 'done') restKeys()
    box.current.querySelector<HTMLElement>('h1')?.focus()
  }, [name, page.on])

  const number = here ? steps.indexOf(here) + 1 : 0
  const how = step && howIs(step, props)
  return (
    <Explains value={explains}>
      <div ref={box} className="walk" data-asking={asking !== undefined || undefined}>
        {page.on !== 'sheet' && (
          <Rail {...props} here={here?.id} />
        )}
        <div className="walk-main">
          {asking && page.on !== 'sheet' && (
            <div className="walk-strip">
              <Logo />
              <strong><Words>{walk.title}</Words></strong>
              {number > 0 && (
                <Pill tone={how === 'failed' ? 'stuck' : 'mut'}>
                  {`Step ${String(number)} of ${String(steps.length)}${how && how !== 'todo' ? ` · ${howWords[how]}` : ''}`}
                </Pill>
              )}
              <span />
              <Goes returnTo={headHere}><Button size="small" onPress={asking.onClose}>All steps</Button></Goes>
            </div>
          )}
          <div className="walk-both">
            <div className="walk-here">
              {page.on === 'before' && <BeforePage {...props} />}
              {page.on === 'half' && <HalfPage {...props} />}
              {step && <StepPage key={step.id} {...props} step={step} />}
              {page.on === 'sheet' && <Sheet {...props} />}
              {page.on === 'done' && <DonePage key={name} {...props} />}
            </div>
            {asking && <AskAgent asking={asking} onCopy={() => onCopy(asking.step)} off={off} />}
          </div>
        </div>
      </div>
    </Explains>
  )
}

/** Whether the focus is somewhere that another page of the walk doesn't change: in the chat beside
    it, or outside of the walk. What the walk stands in has it when nothing else does. */
function isElsewhere(walk: HTMLElement): boolean {
  const has = document.activeElement
  if (!has || has.contains(walk)) return false
  return !walk.contains(has) || has.closest('.walk-ask') !== null
}

/** Whether somebody is writing or picking something here. The button that opens the app's own box is
    no field: whoever has pasted there waits for the look. Nor is a tick, which says that a step is
    done. */
function isInAField(): boolean {
  const has = document.activeElement
  if (!has) return false
  return has.closest('.pop') !== null || (has.closest('.walk') !== null && has.matches('input:not([type=checkbox]), textarea, [role=radio], .picker-button'))
}

/** All steps at the left, and how each one stands. */
function Rail({ here, ...props }: WalkProps & { here: string | undefined }) {
  const { walk, page, stopped, doing, refused } = props
  const left = page.on === 'done' ? atTheEnd(walk).filter((one) => howIs(one, props) === 'todo') : []
  return (
    <nav className="walk-rail" aria-label={walk.title}>
      <div className="walk-name"><Logo /><strong><Words>{walk.title}</Words></strong></div>
      <ol>
        {walk.steps.map((step, i) => {
          const how = howIs(step, props)
          const isHere = step.id === here
          const isStopped = page.on === 'half' && step.id === stopped?.step
          // It says so of every step, also of one that isn't open.
          const words = isStopped ? 'Stopped here'
            : doing === step.id ? 'Working on it…'
            : refused?.step === step.id ? 'Not done'
            : left.includes(step) ? (left.length === 1 ? 'Last step' : 'Your next steps')
            : howWords[how]
          return (
            <li key={step.id} aria-current={isHere ? 'step' : undefined} data-how={how}>
              {isStopped ? <Icon name="away" color="prog" /> : <HowMark how={how} isHere={isHere && page.on === 'step'} />}
              <span>
                {i + 1}. <Say>{nameOf(step.does)}</Say>
                {words !== '' && <small>{words}</small>}
              </span>
            </li>
          )
        })}
      </ol>
      <p>
        {page.on === 'half' ? 'Setup incomplete. Nothing uses it yet.'
          : page.on === 'done' ? 'Checked by Nonlinear wherever it can.'
          : 'You can stop and resume later. Nothing is used until every step succeeds.'}
      </p>
    </nav>
  )
}
