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
import { atTheEnd, howIs, isDone, nameOf, pageAfter } from './how.ts'
import { howWords, HowMark, Pill, Say } from './pieces.tsx'
import { Explains, type WalkProps } from './props.ts'
import { Sheet } from './sheet.tsx'
import { StepPage } from './step-page.tsx'
import './walk.css'

/** The one part for whatever gets connected: it leads there step by step, looks whether each step
    worked, and says what to try if it didn't. It fills what it stands in.

    It keeps nothing itself but which words are folded. What is done, typed and picked comes from
    whoever uses it, and goes there with each press. */
export function Walk(props: WalkProps) {
  const { walk, page, onPage, explains = [], asking, onCopy, off } = props
  const { steps } = walk
  const box = useRef<HTMLDivElement>(null)
  const end = atTheEnd(walk)
  const step = page.on === 'step' ? steps.find(({ id }) => id === page.step) : undefined
  const here = page.on === 'half' ? steps.find(({ id }) => id === props.stopped?.step) : page.on === 'done' ? steps.find((one) => !isDone(howIs(one, props))) : step
  const name = step ? `step ${step.id}` : page.on

  // A step that has worked goes on to the next one by itself, and so does the sheet to its end.
  // Only at the moment in which that happens: whoever goes back to it wants to read it.
  const isIn = step ? isDone(howIs(step, props)) : page.on === 'sheet' && steps.every((one) => end.includes(one) || isDone(howIs(one, props)))
  const before = useRef({ name, isIn })
  const goOn = useEffectEvent(() => {
    // Somebody is reading an answer beside it, or writing a question.
    if (asking) return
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

  // Another page is read out: its head gets the focus. Not when the walk opens: whoever opened it
  // sees to that.
  const shown = useRef(name)
  useLayoutEffect(() => {
    if (shown.current === name) return
    shown.current = name
    box.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [name])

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
              <Button size="small" onPress={asking.onClose}>All steps</Button>
            </div>
          )}
          <div className="walk-both">
            <div className="walk-here">
              {page.on === 'before' && <BeforePage {...props} />}
              {page.on === 'half' && <HalfPage {...props} />}
              {step && <StepPage key={step.id} {...props} step={step} />}
              {page.on === 'sheet' && <Sheet {...props} />}
              {page.on === 'done' && <DonePage {...props} />}
            </div>
            {asking && <AskAgent asking={asking} onCopy={() => onCopy(asking.step)} off={off} />}
          </div>
        </div>
      </div>
    </Explains>
  )
}

/** All steps at the left, and how each one stands. */
function Rail({ here, ...props }: WalkProps & { here: string | undefined }) {
  const { walk, page, stopped } = props
  const end = atTheEnd(walk)
  return (
    <nav className="walk-rail" aria-label={walk.title}>
      <div className="walk-name"><Logo /><strong><Words>{walk.title}</Words></strong></div>
      <ol>
        {walk.steps.map((step, i) => {
          const how = howIs(step, props)
          const isHere = step.id === here
          const isStopped = page.on === 'half' && step.id === stopped?.step
          const words = isStopped ? 'Stopped here' : page.on === 'done' && how === 'todo' && end.includes(step) ? 'Left for you' : howWords[how]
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
        {page.on === 'half' ? 'Half done. Nothing uses it yet.'
          : page.on === 'done' ? 'Checked by Nonlinear wherever it can.'
          : 'Stop anywhere and come back later. Nothing is used until every step has worked.'}
      </p>
    </nav>
  )
}
