import { useState } from 'react'
import { Logo, StatusMark } from '../icons/marks.tsx'
import { Button } from '../parts/button.tsx'
import { Words } from '../parts/long-words.tsx'
import { Refused } from '../parts/refused.tsx'
import { Tick } from '../parts/tick.tsx'
import type { Step } from '../wire/Step.ts'
import { Asked } from './asks.tsx'
import { Failed, Theirs } from './failed.tsx'
import { atTheEnd, busy, howIs, inTheMiddle, isDone, nameOf, theirsIn } from './how.ts'
import { Foot, Page } from './page.tsx'
import { Fold, GoButton, Goes, headHere, howWords, HowMark, Pill, SaidTick, Say } from './pieces.tsx'
import { SAVING, type WalkProps } from './props.ts'
import { ASKING, WouldDo } from './step-page.tsx'

/** "I know how this works": everything that is asked on one page, and no steps. */
export function Sheet(props: WalkProps) {
  const { walk, answers, looking, doing, saving, would, refused, beside = [], asking, onPage, onSay, onLookAtAll, onDoAll, onOther, onOpenMac, onLater, off } = props
  const [isMore, setIsMore] = useState(false)
  const { company, title } = walk
  const end = atTheEnd(walk)
  const before = inTheMiddle(walk)
  const looks = before.filter(({ check }) => 'looks' in check)
  const does = looks.filter((one) => one.can_do !== null && howIs(one, props) !== 'checked')
  const isAsking = does.some(({ id }) => would[id] === undefined)
  const isLooking = looking.length > 0 && doing === null
  /** All of it is done, and somebody was in a field, or in the chat, when it was. */
  const isAll = before.every((one) => isDone(howIs(one, props)))
  /** Everything that Nonlinear looks at works, and the person hasn't said the rest. */
  const isUpToYou = looks.length > 0 && looks.every((one) => howIs(one, props) === 'checked') && before.some((one) => howIs(one, props) === 'todo')
  const firstOpen = before.find((one) => !isDone(howIs(one, props))) ?? before[0]
  return (
    <>
      <header className="walk-top">
        <Logo />
        <h1 tabIndex={-1}><Words>{title}</Words></h1>
        <Pill>All on one sheet</Pill>
        <span />
        {!asking && firstOpen && (
          <Goes returnTo={headHere}>
            <Button onPress={() => { onPage({ on: 'step', step: firstOpen.id }) }}>Use guided steps</Button>
          </Goes>
        )}
      </header>
      <Page
        name={title}
        wide
        foot={
          <Foot note={doing !== null ? 'Nonlinear is doing it…' : looking.length > 0 ? 'Looking…' : isUpToYou ? 'All that can be checked works. Tick what only you can tell, and it is done.' : 'Remembered: the next setup opens on one sheet too.'} onLater={onLater}>
            <Button
              look={does.length > 0 || isAll ? 'secondary' : 'primary'}
              size="tall"
              isPending={isLooking}
              onPress={onLookAtAll}
              off={off ?? (isLooking ? undefined : busy(props))}
            >Check all</Button>
            {isAll && (
              <Goes returnTo={headHere}>
                <Button look="primary" size="tall" onPress={() => { onPage({ on: 'done' }) }}>Go on</Button>
              </Goes>
            )}
            {does.length > 0 && (
              <Goes returnTo={headHere}>
                <Button look="primary" size="tall" isDisabled={isAsking} isPending={doing !== null} onPress={onDoAll} off={off ?? (doing === null ? busy(props) : undefined)}>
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
            const go = <GoButton go={step.go} says={step.go_says} company={company} of={nameOf(step.does)} look="text" onOpenMac={onOpenMac} />
            const isSaving = saving?.what === 'said' && saving.step === step.id
            const asks = step.asks.map((ask, i) => (
              <li key={ask.id}>
                <div>
                  <strong>{ask.name}</strong>
                  {ask.needs !== null && <small><Say explain>{ask.needs}</Say></small>}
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
                  <Tick
                    label="I’ve done it"
                    isSelected={isSaid}
                    isReadOnly={isSaving}
                    onChange={(is) => { onSay(step.id, is) }}
                    off={off ?? (saving && !isSaving ? SAVING : undefined)}
                  />
                  {isSaving ? <span role="status">Saving…</span> : isSaid && <span><SaidTick size={15} />You said so</span>}
                  <Refused what="Not saved.">{refused?.step === step.id && !isSaving ? <Say>{refused.says}</Say> : undefined}</Refused>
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
                <GoButton go={step.go} says={step.go_says} company={company} of={nameOf(step.does)} look="text" onOpenMac={onOpenMac} />
              </div>
            </li>
          ))}
        </ul>
        <Refused>{refused && !before.some(({ id }) => id === refused.step) ? <Say>{refused.says}</Say> : undefined}</Refused>
        {beside.length > 0 && (
          <Fold title="More options" count={beside.length} isOpen={isMore} onOpenChange={setIsMore}>
            <p>Other ways to the same:</p>
            <div className="walk-still-do">
              {beside.map(({ id, title: name }) => <Button key={id} look="text" onPress={() => { onOther(id) }}><Words>{name}</Words></Button>)}
            </div>
          </Fold>
        )}
      </Page>
    </>
  )
}

/** One thing that Nonlinear looks at, how it went, and what it would do about it. */
function Check(props: WalkProps & { step: Step }) {
  const { walk: { company }, step, said, looking, doing, would, refused, asking, onAsk, onCopy, onOpenMac } = props
  const { id, does, can_do: canDo } = step
  const how = howIs(step, props)
  const last = said[id]
  const failed = typeof last === 'object' && 'failed' in last ? last.failed : undefined
  const theirs = theirsIn(last)
  const lines = would[id]
  const isOpen = canDo !== null && how !== 'checked'
  const words = doing === id ? 'Doing it…' : looking.includes(id) ? 'Looking…' : how === 'todo' ? (canDo === null ? 'Not checked yet' : 'Runs on press') : howWords[how]
  return (
    <li>
      <div>
        <HowMark how={how} size={16} />
        <strong><Say>{nameOf(does)}</Say></strong>
        <span role="status">{words}</span>
      </div>
      {typeof last === 'object' && 'works' in last && <p><Say>{last.works.found}</Say></p>}
      {typeof last === 'object' && 'cant_tell' in last && <p><Say>{last.cant_tell}</Say></p>}
      {isOpen && (
        lines === undefined ? <p>{refused?.step === id ? 'Nonlinear couldn’t work out what it would do.' : ASKING}</p>
          : lines.length === 0 ? <p>There is nothing left to do here.</p>
          : <WouldDo lines={lines} />
      )}
      {failed && (
        <Goes returnTo={headHere}>
          <Failed step={step} kind={failed.kind}>
            <GoButton go={step.go} says={step.go_says} company={company} of={nameOf(does)} look="primary" onOpenMac={onOpenMac} />
            {!asking && <Goes returnTo={headHere}><Button onPress={() => { onAsk(id) }}>Ask an agent</Button></Goes>}
          </Failed>
          {theirs !== undefined && <Theirs company={company} text={theirs} onCopy={() => onCopy(id)} />}
        </Goes>
      )}
      <Refused what="Nothing was done.">{refused?.step === id ? <Say>{refused.says}</Say> : undefined}</Refused>
    </li>
  )
}
