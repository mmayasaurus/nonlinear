import { Icon } from '../icons/icon.tsx'
import { When } from '../parts/ago.tsx'
import { Button } from '../parts/button.tsx'
import { Refused } from '../parts/refused.tsx'
import { howIs, nameOf } from './how.ts'
import { Foot, KnowHow, Page } from './page.tsx'
import { GoButton, Goes, Head, headHere, howWords, HowMark, Pill, Say } from './pieces.tsx'
import { SAVING, type Saving, type WalkProps } from './props.ts'

/** It was stopped in the middle, and somebody opened it again. */
export function HalfPage(props: WalkProps) {
  const { walk, stopped, leftThere, saving, refused, answers, onPage, onLater, onStartOver, onLeftThereGone, onOpenMac, off } = props
  const { steps, company } = walk
  const at = steps.findIndex(({ id }) => id === stopped?.step)
  const step = steps[at]
  if (!step) return null
  const number = String(at + 1)
  // What was typed is still there. Only a secret is gone.
  const isGone = step.asks.some(({ id, form }) => form === 'secret' && answers.boxes[id] === 'gone')
  /** One thing is saved at a time. */
  const offFor = (what: Saving['what']) => off ?? (saving && saving.what !== what ? SAVING : undefined)
  const left = steps.length - at - 1
  const page = leftThere && steps.find(({ id }) => id === leftThere.step)
  return (
    <Page
      name={walk.title}
      foot={
        <Foot note={`Starting over clears what is done here${company === null ? '.' : `, and touches nothing at ${company}.`}`} onLater={onLater}>
          <Button size="tall" isPending={saving?.what === 'over'} onPress={onStartOver} off={offFor('over')}>Start over</Button>
          <Button look="primary" size="tall" onPress={() => { onPage({ on: 'step', step: step.id }) }} off={saving?.what === 'over' ? SAVING : undefined}>{`Go on from step ${number}`}</Button>
        </Foot>
      }
    >
      <Head over={<Pill tone="prog">{`Half done · Stopped at step ${number}`}</Pill>} name={walk.title} action={<KnowHow onPage={onPage} />}>
        <p className="walk-lead" data-quiet>
          You stopped at step {number}{stopped?.at !== undefined && <> on <When at={stopped.at} form="plain" /></>}. <strong>Nothing in Nonlinear uses it yet.</strong>
        </p>
      </Head>
      <ul className="walk-card walk-left-off" aria-label="Where you left off">
        {steps.slice(0, at).map((one, i) => {
          const how = howIs(one, props)
          const when = props.done[one.id]
          return (
            <li key={one.id}>
              <HowMark how={how} />
              <strong>{i + 1}. <Say>{nameOf(one.does)}</Say></strong>
              <span>{howWords[how]}{how !== 'todo' && when !== undefined && <> · <When at={when} form="plain" /></>}</span>
            </li>
          )
        })}
        <li data-here>
          <Icon name="away" color="prog" />
          <div>
            <strong>{number}. <Say>{nameOf(step.does)}</Say></strong>
            {isGone && <p>Paste a key again. Nonlinear didn’t keep the last one.</p>}
          </div>
          <span>Stopped here</span>
        </li>
        {left > 0 && (
          <li data-rest>
            {left === 1 ? `Step ${String(at + 2)} hasn’t` : `Steps ${String(at + 2)} to ${String(steps.length)} haven’t`} been done yet.
          </li>
        )}
      </ul>
      {leftThere && (
        <Goes returnTo={headHere}>
          <section className="walk-well walk-still" aria-labelledby="walk-still">
            <Icon name="key" size={19} color="prog" />
            <div>
              <h2 id="walk-still">
                The key you made on <When at={leftThere.madeAt} form="plain" /> may still work{company !== null && ` at ${company}`}
              </h2>
              <p>
                If you kept no copy, delete it there and make a new one when you go on.{' '}
                {leftThere.endsAt === null ? 'It never ends by itself.' : <>Otherwise it ends on <When at={leftThere.endsAt} form="plain" />.</>}
              </p>
              <div className="walk-still-do">
                {page && <GoButton go={page.go} says={page.go_says} company={company} look="text" onOpenMac={onOpenMac} />}
                <Button look="text" isPending={saving?.what === 'deleted'} onPress={() => { onLeftThereGone('deleted') }} off={offFor('deleted')}>It’s deleted</Button>
                <Button look="text" isPending={saving?.what === 'ended'} onPress={() => { onLeftThereGone('ended') }} off={offFor('ended')}>It has ended</Button>
              </div>
            </div>
          </section>
        </Goes>
      )}
      <Refused what="Not saved.">{saving || !refused ? undefined : <Say>{refused.says}</Say>}</Refused>
      <p className="walk-small">When you go on, Nonlinear looks again at every step that it can check, in case something changed meanwhile.</p>
    </Page>
  )
}
