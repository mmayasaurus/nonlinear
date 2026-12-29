import { StatusMark } from '../icons/marks.tsx'
import { Ago, When } from '../parts/ago.tsx'
import { Button } from '../parts/button.tsx'
import { Words } from '../parts/long-words.tsx'
import { Refused } from '../parts/refused.tsx'
import type { Step } from '../wire/Step.ts'
import { atTheEnd, howIs, inTheMiddle, isDone, nameOf, restOf, type SoFar } from './how.ts'
import { Foot, Page } from './page.tsx'
import { GoButton, Goes, Head, headHere, howWords, HowMark, Pill, SaidTick, Say } from './pieces.tsx'
import { SAVING, type WalkProps } from './props.ts'

/** The end: what works now, by what was really looked at, and what is left for the person. */
export function DonePage(props: WalkProps) {
  const { walk, said, done, next, leftThere, looking, saving, refused, onOther, onSay, onPage, onOpenMac, onTakeAway, onLater, onDone, off } = props
  const { steps, company, title } = walk
  const before = inTheMiddle(walk)
  const broken = before.find((one) => !isDone(howIs(one, props)))
  const looked = before.filter(({ check }) => 'looks' in check)
  const shown = looked.length > 0 ? looked : before
  const left = atTheEnd(walk).filter((one) => howIs(one, props) === 'todo')
  const at = Math.max(0, ...shown.map(({ id }) => done[id] ?? 0))
  if (broken) {
    const number = String(steps.indexOf(broken) + 1)
    const isSaid = 'you_say' in broken.check
    const cantTell = howIs(broken, props) === 'cant_tell'
    const worked = done[broken.id] !== undefined
    return (
      <Page
        name={title}
        foot={
          <Foot note={isSaid ? undefined : `Step ${number} says what to try.`} onLater={onLater}>
            <Button look="primary" size="tall" onPress={() => { onPage({ on: 'step', step: broken.id }) }}>{`Go to step ${number}`}</Button>
          </Foot>
        }
      >
        <Head
          mark={<StatusMark kind={isSaid ? 'todo' : cantTell ? 'backlog' : 'stuck'} size={30} silent />}
          name={`${isSaid ? 'Not all of it is done' : cantTell ? 'Nonlinear can’t tell whether all of it works' : 'Not all of it works'}: ${title}`}
        >
          <p className="walk-lead" data-quiet>
            {isSaid ? `Step ${number} is left. Only you can tell whether it’s done.`
              : worked ? `Step ${number} worked before. Nonlinear has looked again, and ${cantTell ? 'got no answer that says so' : 'now it doesn’t work'}.`
              : `Step ${number} ${cantTell ? 'gave no answer that says so' : 'doesn’t work yet'}.`}
          </p>
        </Head>
        <Works label="What Nonlinear found" steps={shown} said={said} done={done} />
      </Page>
    )
  }
  return (
    <Page
      name={title}
      foot={
        <Foot
          note={left.length > 0 ? 'It works already. What is left is up to you.' : undefined}
          before={next && <Button size="tall" onPress={() => { onOther(next.id) }}><Words>{next.title}</Words></Button>}
        >
          <Button look={left.length > 0 ? 'secondary' : 'primary'} size="tall" onPress={onDone}>Done</Button>
        </Foot>
      }
    >
      <Head
        mark={looked.length > 0 ? <StatusMark kind="done" size={30} silent /> : <SaidTick size={30} />}
        name={company === null ? `${title}: done` : `${company} is connected`}
      >
        <p className="walk-lead" role="status" data-quiet>
          {looked.length > 0 ? 'Checked by Nonlinear' : 'You said so'}{at > 0 && <> <Ago at={at} /></>}.{looking.length > 0 && ' Looking again…'}
        </p>
      </Head>
      <h2 className="walk-title">What now works</h2>
      <Works label="What now works" steps={shown} said={said} done={done} />
      {left.map((step) => (
        <Goes key={step.id} returnTo={headHere}>
          <section className="walk-left" aria-label={nameOf(step.does)}>
            <header>
              <StatusMark kind="todo" size={20} silent />
              <h2><Say>{nameOf(step.does)}</Say></h2>
              <Pill tone="acc">{left.length === 1 ? 'Last step' : 'Left for you'}</Pill>
            </header>
            <p>
              <Say explain>{restOf(step.does)}</Say>
              {leftThere?.step === step.id && leftThere.endsAt !== null && <> If you leave it, it ends on <When at={leftThere.endsAt} form="plain" />.</>}
            </p>
            <div>
              <GoButton go={step.go} says={step.go_says} company={company} look="primary" onOpenMac={onOpenMac} />
              <Button
                icon={<SaidTick size={16} />}
                isPending={saving?.what === 'said' && saving.step === step.id}
                onPress={() => { onSay(step.id, true) }}
                off={off ?? (saving?.what === 'said' && saving.step !== step.id ? SAVING : undefined)}
              >I’ve done it</Button>
            </div>
            {'you_say' in step.check && <p data-quiet><Say>{step.check.you_say}</Say></p>}
            <Refused what="Not saved.">{refused?.step === step.id ? <Say>{refused.says}</Say> : undefined}</Refused>
          </section>
        </Goes>
      ))}
      <p className="walk-small">
        You can take it away again at any time.{' '}
        <Button look="text" onPress={onTakeAway} off={off}>Take this connection away…</Button>
      </p>
    </Page>
  )
}

function Works({ label, steps, said, done }: SoFar & { label: string; steps: readonly Step[] }) {
  return (
    <ul className="walk-card walk-works" aria-label={label}>
      {steps.map((step) => {
        const how = howIs(step, { said, done })
        const last = said[step.id]
        const found = how === 'checked' && typeof last === 'object' && 'works' in last ? last.works.found : undefined
        return (
          <li key={step.id}>
            <HowMark how={how} />
            <div>
              <strong><Say>{nameOf(found ?? step.does)}</Say></strong>
              <p>{found === undefined ? (how === 'todo' ? 'Not there now' : howWords[how]) : <Say explain>{restOf(found)}</Say>}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
