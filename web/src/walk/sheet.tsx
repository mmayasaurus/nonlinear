import { useState } from 'react'
import { Logo, StatusMark } from '../icons/marks.tsx'
import { Button } from '../parts/button.tsx'
import { Words } from '../parts/long-words.tsx'
import { Refused } from '../parts/refused.tsx'
import { Tick } from '../parts/tick.tsx'
import type { Step } from '../wire/Step.ts'
import { Asked } from './asks.tsx'
import { Failed, Theirs } from './failed.tsx'
import { atTheEnd, howIs, nameOf } from './how.ts'
import { Foot, Page } from './page.tsx'
import { Fold, GoButton, Goes, headHere, howWords, HowMark, Pill, SaidTick, Say } from './pieces.tsx'
import type { WalkProps } from './props.ts'
import { WouldDo } from './step-page.tsx'

/** "I know how this works": everything that is asked on one page, and no steps. */
export function Sheet(props: WalkProps) {
  const { walk, answers, looking, doing, saving, would, refused, beside = [], asking, onPage, onSay, onLookAtAll, onDoAll, onOther, onOpenMac, onLater, off } = props
  const [isMore, setIsMore] = useState(false)
  const { steps, company, title } = walk
  const end = atTheEnd(walk)
  const before = steps.filter((one) => !end.includes(one))
  const looks = before.filter(({ check }) => 'looks' in check)
  const does = looks.filter((one) => one.can_do !== null && howIs(one, props) !== 'checked')
  const isAsking = does.some(({ id }) => would[id] === undefined)
  const isBusy = looking.length > 0 || doing !== null
  /** Everything that Nonlinear looks at works, and the person hasn't said the rest. */
  const isUpToYou = looks.length > 0 && looks.every((one) => howIs(one, props) === 'checked') && before.some((one) => howIs(one, props) === 'todo')
  const firstOpen = before.find((one) => howIs(one, props) === 'todo') ?? before[0]
  return (
    <>
      <header className="walk-top">
        <Logo />
        <h1 tabIndex={-1}><Words>{title}</Words></h1>
        <Pill>All on one sheet</Pill>
        <span />
        {!asking && firstOpen && <Button onPress={() => { onPage({ on: 'step', step: firstOpen.id }) }}>Use guided steps</Button>}
      </header>
      <Page
        wide
        foot={
          <Foot note={doing !== null ? 'Nonlinear is doing it…' : looking.length > 0 ? 'Looking…' : isUpToYou ? 'All that can be checked works. Tick what only you can tell, and it is done.' : 'Remembered: the next setup opens on one sheet too.'} onLater={onLater}>
            <Button look={does.length > 0 ? 'secondary' : 'primary'} size="tall" isPending={isBusy && doing === null} onPress={onLookAtAll} off={off}>Check all</Button>
            {does.length > 0 && (
              <Goes returnTo={headHere}>
                <Button look="primary" size="tall" isDisabled={isAsking} isPending={doing !== null} onPress={onDoAll} off={off}>
                  Check and do the rest
                </Button>
              </Goes>
            )}
          </Foot>
        }
      >
        <p className="walk-lead" data-quiet>All that is asked, with no steps. Nonlinear checks everything at once, and names what didn’t work.</p>
        <ul className="walk-card walk-fields" aria-label="What is asked">
          {before.flatMap((step) => {
            const isSaid = howIs(step, props) === 'said'
            const go = <GoButton go={step.go} company={company} look="text" onOpenMac={onOpenMac} />
            const asks = step.asks.map((ask, i) => (
              <li key={ask.id}>
                <div>
                  <strong>{ask.name}</strong>
                  {i === 0 && 'looks' in step.check && go}
                </div>
                <Asked ask={ask} answers={answers} hideName off={off} />
              </li>
            ))
            if ('looks' in step.check) return asks
            return [
              ...asks,
              <li key={step.id}>
                <div><strong><Say>{nameOf(step.does)}</Say></strong>{go}</div>
                <div className="walk-says" role="group" aria-label={nameOf(step.does)}>
                  <Tick label="I’ve done it" isSelected={isSaid} onChange={(is) => { onSay(step.id, is) }} off={off} />
                  {saving?.what === 'said' && saving.step === step.id ? <span role="status">Saving…</span> : isSaid && <span><SaidTick size={15} />You said so</span>}
                </div>
              </li>,
            ]
          })}
        </ul>
        <ul className="walk-card walk-checks" aria-label="Checks">
          {looks.map((step) => <Check key={step.id} {...props} step={step} />)}
          {end.map((step) => (
            <li key={step.id} data-rest>
              <div>
                <StatusMark kind="todo" size={16} silent />
                <span className="walk-later">Once all of this works: <Say>{nameOf(step.does)}</Say></span>
                <GoButton go={step.go} company={company} look="text" onOpenMac={onOpenMac} />
              </div>
            </li>
          ))}
        </ul>
        <Refused what="Nothing was done.">{refused?.says}</Refused>
        {beside.length > 0 && (
          <Fold title="More options" count={beside.length} isOpen={isMore} onOpenChange={setIsMore}>
            <p>Other ways to the same:</p>
            <div className="walk-still-do">
              {beside.map(({ id, title: name }) => <Button key={id} look="text" onPress={() => { onOther(id) }}>{name}</Button>)}
            </div>
          </Fold>
        )}
      </Page>
    </>
  )
}

/** One thing that Nonlinear looks at, how it went, and what it would do about it. */
function Check(props: WalkProps & { step: Step }) {
  const { walk: { company }, step, said, looking, doing, would, asking, onAsk, onCopy, onOpenMac } = props
  const { id, does, can_do: canDo } = step
  const how = howIs(step, props)
  const last = said[id]
  const failed = typeof last === 'object' && 'failed' in last ? last.failed : undefined
  const lines = would[id]
  const isOpen = canDo !== null && how !== 'checked'
  const words = doing === id ? 'Doing it…' : looking.includes(id) ? 'Looking…' : how === 'todo' ? (canDo === null ? 'Not checked yet' : 'Runs when you press') : howWords[how]
  return (
    <li>
      <div>
        <HowMark how={how} size={16} />
        <strong><Say>{nameOf(does)}</Say></strong>
        <span role="status">{words}</span>
      </div>
      {typeof last === 'object' && 'works' in last && <p><Say>{last.works.found}</Say></p>}
      {typeof last === 'object' && 'cant_tell' in last && <p><Say>{last.cant_tell}</Say></p>}
      {isOpen && (lines === undefined ? <p>One moment. Nonlinear is working out what it would do.</p> : <WouldDo lines={lines} />)}
      {failed && (
        <Goes returnTo={headHere}>
          <Failed step={step} kind={failed.kind}>
            <GoButton go={step.go} company={company} look="primary" onOpenMac={onOpenMac} />
            {!asking && <Button onPress={() => { onAsk(id) }}>Ask an agent</Button>}
          </Failed>
          {failed.theirs !== null && <Theirs company={company} text={failed.theirs} onCopy={() => onCopy(id)} />}
        </Goes>
      )}
    </li>
  )
}
