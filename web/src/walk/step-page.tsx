import { useState } from 'react'
import { Icon } from '../icons/icon.tsx'
import { StatusMark } from '../icons/marks.tsx'
import { Day } from '../parts/ago.tsx'
import { Button } from '../parts/button.tsx'
import { Refused } from '../parts/refused.tsx'
import type { Step } from '../wire/Step.ts'
import { Asked } from './asks.tsx'
import { Failed, Theirs } from './failed.tsx'
import { busy, howIs, isDone, nameOf, pageAfter, pageBefore, restOf, theirsIn } from './how.ts'
import { Foot, KnowHow, Page } from './page.tsx'
import { Fold, GoButton, Goes, Head, headHere, HowMark, SaidTick, Say } from './pieces.tsx'
import type { WalkProps } from './props.ts'

/** One step on a page of its own: one thing to do, and how it is known that it is done. */
export function StepPage(props: WalkProps & { step: Step }) {
  const { walk, step, said, looking, doing, saving, refused, answers, pictures = {}, asking, onPage, onLook, onSay, onOpenMac, onCopy, onAsk, onLater, off } = props
  const { company } = walk
  const [isDifferent, setIsDifferent] = useState(false)
  const { id, does, see, go, check, can_do: canDo } = step
  const at = walk.steps.indexOf(step)
  const how = howIs(step, props)
  const last = 'looks' in check ? said[id] : undefined
  const failed = typeof last === 'object' && 'failed' in last ? last.failed : undefined
  const isLooking = looking.includes(id)
  const isDoing = doing === id
  const isSaying = saving?.what === 'said' && saving.step === id
  const isIn = isDone(how)
  const theirs = theirsIn(last)
  const rest = restOf(does)
  const picture = step.picture === null ? undefined : pictures[step.picture]
  const no = refused?.step === id ? refused.says : undefined
  const next = pageAfter(walk, id)
  const following = next.on === 'step' ? walk.steps.find((one) => one.id === next.step) : undefined

  const look = (isMain = false) => (
    <Button
      size={isMain ? 'tall' : 'medium'}
      isPending={isLooking && !isDoing}
      onPress={() => { onLook(id) }}
      off={off ?? (doing === null ? undefined : busy(props))}
    >
      Check again
    </Button>
  )
  const ask = (isSmall = false) =>
    !asking && <Goes returnTo={headHere}><Button size={isSmall ? 'small' : 'medium'} onPress={() => { onAsk(id) }}>Ask an agent</Button></Goes>
  const different = (
    <DifferentWords step={step} wentThrough={walk.went_through} isAbove={!failed} />
  )

  const note = isDoing ? 'Nonlinear is doing it…'
    : isLooking ? 'Looking…'
    : isIn ? ('looks' in check ? 'It worked.' : undefined)
    : failed ? 'Check failed. Try the steps above.'
    : how === 'cant_tell' ? 'Nonlinear couldn’t verify this step. See the reason above.'
    : last === 'not_yet' ? 'Still checking. Nonlinear will keep checking while this page is open.'
    : 'Nothing is used until every step succeeds.'
  const right = isIn ? (
    <Goes key="on" returnTo={headHere}>
      <Button look="primary" size="tall" onPress={() => { onPage(next) }}>
        {following ? `Continue to step ${String(walk.steps.indexOf(following) + 1)}: ${nameOf(following.does)}` : 'Continue'}
      </Button>
    </Goes>
  ) : 'you_say' in check ? (
    <Goes key="say" returnTo={headHere}>
      <Button look="primary" size="tall" isPending={isSaying} onPress={() => { onSay(id, true) }} off={off}>I’ve done it</Button>
    </Goes>
  ) : failed ? !asking && (
    <Goes key="different" returnTo={headHere}>
      <Button look="quiet" size="tall" aria-expanded={isDifferent} onPress={() => { setIsDifferent(!isDifferent) }}>
        It looks different here
      </Button>
    </Goes>
  ) : (
    <Goes key="look" returnTo={headHere}>{look(true)}</Goes>
  )

  return (
    <Page
      name={nameOf(does)}
      foot={
        <Foot note={note} onLater={onLater} onBack={() => { onPage(pageBefore(walk, id)) }}>
          {right}
        </Foot>
      }
    >
      {failed ? (
        <Head mark={<span className="walk-number" aria-hidden="true">{at + 1}</span>} name={nameOf(does)} action={!asking && <KnowHow onPage={onPage} />} />
      ) : (
        <Head
          over={
            <>
              <strong>Step {at + 1} of {walk.steps.length}</strong>
              <span>{'looks' in check ? 'Checked by Nonlinear' : 'Only you can confirm this'}</span>
            </>
          }
          name={nameOf(does)}
          action={!asking && <KnowHow onPage={onPage} />}
        >
          {rest !== '' && <p className="walk-lead"><Say explain>{rest}</Say></p>}
        </Head>
      )}
      {!failed && (
        <Goes returnTo={headHere}>
          <div className="walk-upper">
            <div>
              <GoButton go={go} says={step.go_says} company={company} onOpenMac={onOpenMac} />
              <div className="walk-well walk-see">
                <h2>{canDo !== null && !isIn ? 'What you’ll see there afterwards' : 'You should see this now'}</h2>
                <p><Say explain>{see}</Say></p>
              </div>
            </div>
            {!isDifferent && picture}
          </div>
        </Goes>
      )}
      {step.asks.length > 0 && (
        <div className="walk-asks">
          {step.asks.map((one) => (
            <Asked key={one.id} ask={one} answers={answers} hideName={one.form === 'secret' && step.asks.length === 1} onEnter={'looks' in check ? () => { if (!isLooking && doing === null && off === undefined) onLook(id) } : undefined} off={off} />
          ))}
        </div>
      )}
      {typeof last === 'object' && 'works' in last && (
        <div className="walk-found" role="status">
          <StatusMark kind="done" size={18} silent />
          <div><strong>Checked by Nonlinear</strong><p><Say>{last.works.found}</Say></p></div>
        </div>
      )}
      {typeof last === 'object' && 'cant_tell' in last && (
        <div className="walk-found" role="status">
          <HowMark how="cant_tell" />
          <div><strong>Nonlinear can’t tell whether this worked</strong><p><Say>{last.cant_tell}</Say></p></div>
        </div>
      )}
      {'you_say' in check && (
        <p className="walk-why">
          {isIn ? <SaidTick size={17} /> : <Icon name="person" size={17} />}
          <span>{isIn ? 'You confirmed this step. ' : 'Nobody checks this step. '}<Say explain>{check.you_say}</Say></span>
        </p>
      )}
      {failed && (
        <>
          <Goes returnTo={headHere}>
            <Failed step={step} kind={failed.kind}>
              <GoButton go={go} says={step.go_says} company={company} look="primary" onOpenMac={onOpenMac} />
              {look()}
              {ask()}
            </Failed>
          </Goes>
          {theirs !== undefined && <Theirs company={company} text={theirs} onCopy={() => onCopy(id)} />}
        </>
      )}
      {canDo !== null && !isIn && <Goes returnTo={headHere}><DoIt {...props} isDoing={isDoing} /></Goes>}
      <Refused what={'you_say' in check ? 'Not saved.' : 'Nothing was done.'}>{isSaying || no === undefined ? undefined : <Say>{no}</Say>}</Refused>
      {failed ? (
        isDifferent && !asking && <section className="walk-fold walk-fold-inside" aria-label="It looks different here">{different}</section>
      ) : (
        <Goes returnTo={headHere}>
          <Fold
            title="It looks different here"
            note={<TriedOn day={walk.went_through} />}
            action={ask(true)}
            isOpen={isDifferent}
            onOpenChange={setIsDifferent}
          >
            {different}
          </Fold>
        </Goes>
      )}
    </Page>
  )
}

function TriedOn({ day }: { day: string | null }) {
  return day === null ? 'Not tested yet' : <>Last checked <Day on={day} form="plain" /></>
}

/** What helps whoever sees something else than the picture shows: the words that the walk has for
    this. Without them, how old the step is and where it is. The step's own words come once more
    only where they don't stand above, which is after a failure. */
function DifferentWords({ step: { does, see, go, different }, wentThrough, isAbove }: { step: Step; wentThrough: string | null; isAbove: boolean }) {
  const rest = restOf(does)
  if (different !== null) return <p><Say explain>{different}</Say></p>
  const where = go !== null && 'page' in go ? <><dt>Where</dt><dd><code><Say>{go.page}</Say></code></dd></> : null
  return (
    <>
      <p>
        {wentThrough === null
          ? 'These steps haven’t been verified yet. Labels on their page may differ.'
          : <>Last tested on <Day on={wentThrough} form="plain" />. Names and places on their page may have changed since.</>}
        {' '}{isAbove ? 'Go by the words above.' : 'Go by what the step is for:'}
      </p>
      {isAbove ? where && <dl>{where}</dl> : (
        <dl>
          <dt>What to do</dt><dd><Say>{nameOf(does)}</Say>{rest === '' ? '.' : <>. <Say>{rest}</Say></>}</dd>
          {where}
          <dt>What you should see</dt><dd><Say>{see}</Say></dd>
        </dl>
      )}
    </>
  )
}

/** What Nonlinear would do in place of the person. All of it stands there before the press. */
function DoIt({ walk: { company, costs }, step: { id }, would, isDoing, looking, doing, refused, onDo, off }: WalkProps & { step: Step; isDoing: boolean }) {
  const lines = would[id]
  const left = lines === undefined ? (refused?.step === id ? NO_IDEA : ASKING) : lines.length === 0 ? NOTHING : undefined
  return (
    <section className="walk-do" aria-labelledby="walk-do">
      <h2 id="walk-do">Do this for me</h2>
      {lines === undefined ? (
        <p role="status">{left}</p>
      ) : lines.length === 0 ? (
        <p>{left}</p>
      ) : (
        <>
          <p>Review what Nonlinear will do{company !== null && ` at ${company}`} before continuing:</p>
          <WouldDo lines={lines} />
        </>
      )}
      <div className="walk-do-foot">
        <Button
          look="primary"
          size="tall"
          isPending={isDoing}
          onPress={() => { onDo(id) }}
          off={off ?? (isDoing ? undefined : left ?? busy({ looking, doing }))}
        >
          Do this for me
        </Button>
        <span>What it costs: <Say>{`${nameOf(costs)}.`}</Say> Nothing starts until you choose “Do this for me”.</span>
      </div>
    </section>
  )
}

/** As long as nobody knows what it would do. */
export const ASKING = 'Nonlinear is checking what this action would do.'
const NO_IDEA = 'Nonlinear couldn’t work out what it would do.'
const NOTHING = 'There is nothing left to do here.'

export function WouldDo({ lines }: { lines: readonly string[] }) {
  return <ol className="walk-would">{lines.map((line, i) => <li key={i}><span><Say explain>{line}</Say></span></li>)}</ol>
}
