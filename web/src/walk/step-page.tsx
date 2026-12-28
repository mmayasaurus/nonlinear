import { useState } from 'react'
import { Icon } from '../icons/icon.tsx'
import { StatusMark } from '../icons/marks.tsx'
import { Day } from '../parts/ago.tsx'
import { Button } from '../parts/button.tsx'
import { Refused } from '../parts/refused.tsx'
import type { Step } from '../wire/Step.ts'
import { Asked } from './asks.tsx'
import { Failed, Theirs } from './failed.tsx'
import { howIs, isDone, nameOf, pageAfter, pageBefore, restOf } from './how.ts'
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
      off={off ?? (isDoing ? 'Not while Nonlinear does this step' : undefined)}
    >
      Look again
    </Button>
  )
  const ask = (isSmall = false) =>
    !asking && <Goes returnTo={headHere}><Button size={isSmall ? 'small' : 'medium'} onPress={() => { onAsk(id) }}>Ask an agent</Button></Goes>
  const different = (
    <DifferentWords step={step} wentThrough={walk.went_through} />
  )

  const note = isDoing ? 'Nonlinear is doing it…'
    : isLooking ? 'Looking…'
    : isIn ? ('looks' in check ? 'It worked.' : undefined)
    : how === 'cant_tell' ? 'Nonlinear can’t tell yet. The reason stands above.'
    : last === 'not_yet' ? 'Not there yet. Nonlinear goes on looking while this page is open.'
    : 'Nothing is used until every step has worked.'
  const right = isIn ? (
    <Goes key="on" returnTo={headHere}>
      <Button look="primary" size="tall" onPress={() => { onPage(next) }}>
        {following ? `Go on to step ${String(walk.steps.indexOf(following) + 1)}: ${nameOf(following.does)}` : 'Go on'}
      </Button>
    </Goes>
  ) : 'you_say' in check ? (
    <Goes key="say" returnTo={headHere}>
      <Button look="primary" size="tall" isPending={isSaying} onPress={() => { onSay(id, true) }} off={off}>I’ve done it</Button>
    </Goes>
  ) : failed ? !asking && (
    <Button key="different" look="quiet" size="tall" aria-expanded={isDifferent} onPress={() => { setIsDifferent(!isDifferent) }}>
      It looks different here
    </Button>
  ) : (
    <Goes key="look" returnTo={headHere}>{look(true)}</Goes>
  )

  return (
    <Page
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
              <span>{'looks' in check ? 'Checked by Nonlinear' : 'Only you can tell'}</span>
            </>
          }
          name={nameOf(does)}
          action={!asking && <KnowHow onPage={onPage} />}
        >
          {rest !== '' && <p className="walk-lead"><Say explain>{rest}</Say></p>}
        </Head>
      )}
      {!failed && (
        <div className="walk-upper">
          <div>
            <GoButton go={go} company={company} onOpenMac={onOpenMac} />
            <div className="walk-well walk-see">
              <h2>{canDo !== null && !isIn ? 'What you’ll see there afterwards' : 'You should see this now'}</h2>
              <p><Say explain>{see}</Say></p>
            </div>
          </div>
          {!isDifferent && picture}
        </div>
      )}
      {step.asks.length > 0 && (
        <div className="walk-asks">
          {step.asks.map((one) => (
            <Asked key={one.id} ask={one} answers={answers} hideName={one.form === 'secret' && step.asks.length === 1} onEnter={() => { if (!isLooking && !isDoing && off === undefined) onLook(id) }} off={off} />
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
          <span>{isIn ? 'You said so. ' : 'Nobody checks this step. '}<Say explain>{check.you_say}</Say></span>
        </p>
      )}
      {failed && (
        <>
          <Goes returnTo={headHere}>
            <Failed step={step} kind={failed.kind}>
              <GoButton go={go} company={company} look="primary" onOpenMac={onOpenMac} />
              {look()}
              {ask()}
            </Failed>
          </Goes>
          {failed.theirs !== null && <Theirs company={company} text={failed.theirs} onCopy={() => onCopy(id)} />}
        </>
      )}
      {canDo !== null && !isIn && <DoIt {...props} isDoing={isDoing} />}
      <Refused what={'you_say' in check ? 'Not saved.' : 'Nothing was done.'}>{isSaying ? undefined : no}</Refused>
      {failed ? (
        isDifferent && !asking && <section className="walk-fold walk-fold-inside" aria-label="It looks different here">{different}</section>
      ) : (
        <Fold
          title="It looks different here"
          note={<TriedOn day={walk.went_through} />}
          action={ask(true)}
          isOpen={isDifferent}
          onOpenChange={setIsDifferent}
        >
          {different}
        </Fold>
      )}
    </Page>
  )
}

function TriedOn({ day }: { day: string | null }) {
  return day === null ? 'Not tried yet' : <>Last tried <Day on={day} form="plain" /></>
}

/** The step in words, for whoever sees something else than the picture shows. */
function DifferentWords({ step: { does, see, go }, wentThrough }: { step: Step; wentThrough: string | null }) {
  const rest = restOf(does)
  return (
    <>
      <p>
        {wentThrough === null
          ? 'Nobody has gone through this yet, so names on their page may be others.'
          : <>Somebody last went through this on <Day on={wentThrough} form="plain" />. Names and places on their page may have changed since.</>}
        {' '}Go by what the step is for:
      </p>
      <dl>
        <dt>What to do</dt><dd><Say>{nameOf(does)}</Say>{rest === '' ? '.' : <>. <Say>{rest}</Say></>}</dd>
        {go !== null && 'page' in go && <><dt>Where</dt><dd><code><Say>{go.page}</Say></code></dd></>}
        <dt>What you should see</dt><dd><Say>{see}</Say></dd>
      </dl>
    </>
  )
}

/** What Nonlinear would do in place of the person. All of it stands there before the press. */
function DoIt({ walk: { company, costs }, step: { id }, would, isDoing, looking, onDo, off }: WalkProps & { step: Step; isDoing: boolean }) {
  const lines = would[id]
  return (
    <section className="walk-do" aria-labelledby="walk-do">
      <h2 id="walk-do">Do it for me</h2>
      {lines === undefined ? (
        <p role="status">One moment. Nonlinear is working out what it would do.</p>
      ) : (
        <>
          <p>Before you press, here is everything that Nonlinear will do{company !== null && ` at ${company}`}:</p>
          <WouldDo lines={lines} />
        </>
      )}
      <div className="walk-do-foot">
        <Button
          look="primary"
          size="tall"
          isDisabled={lines === undefined}
          isPending={isDoing}
          onPress={() => { onDo(id) }}
          off={off ?? (looking.includes(id) && !isDoing ? 'Not while Nonlinear is looking' : undefined)}
        >
          Do it for me
        </Button>
        <span>What it costs: <Say>{`${nameOf(costs)}.`}</Say> Nothing starts before you press.</span>
      </div>
    </section>
  )
}

export function WouldDo({ lines }: { lines: readonly string[] }) {
  return <ol className="walk-would">{lines.map((line, i) => <li key={i}><span><Say explain>{line}</Say></span></li>)}</ol>
}
