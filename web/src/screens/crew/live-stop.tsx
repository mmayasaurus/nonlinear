import { useEffect, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { StoppedChat } from '../../wire/StoppedChat.ts'
import type { StoppedView } from '../rooms/made-of.ts'
import { useChoice } from '../shell/router.tsx'
import { askAgain, useAfterYes, useClosesWithItsData } from './live-asks.ts'
import { No } from './no.tsx'
import { StopAll } from './stop-all.tsx'
import { programIds, programs } from './words.ts'
import { StopMark } from './stop-mark.tsx'

const question = { window: 'work_stop' } as const

/** Everything that was stopped, or nothing while work goes on. */
export function useStop() {
  const { answer } = useAnswer(question, { parts: ['crew'] })
  return answer?.at == null ? undefined : answer
}

export function useStopped() {
  return useStop() !== undefined
}

export function StoppedLink() {
  return <Button look="plain" href="/crew" icon={<StopMark />}>Everything is stopped</Button>
}

function where(place: string) {
  const program = programIds.find((id) => id === place)
  return program ? programs[program].name : place || 'the other program'
}

function about(chat: StoppedChat) {
  return [chat.name, chat.model].filter(Boolean).join(' · ') || 'Chat'
}

export function useStopAll(off: string | undefined) {
  const store = useStore()
  const { crew } = useBasics()
  const [choice, choose] = useChoice('stop', '', ['', 'ask'])
  const { answer, problem } = useAnswer(question, { anyIssue: true, parts: ['crew', 'chats'] })
  // The sidebar watches for a stop, but not for every chat. Get the list
  // again on opening, even when the sidebar has an older answer.
  useEffect(() => { if (choice) askAgain(store, question) }, [store, choice])
  const [refused, refuse] = useState<string>()
  const [isSaving, saving] = useState(false)
  const sending = useRef(false)
  const close = () => { choose('') }
  const afterYes = useAfterYes(close)
  useClosesWithItsData(choice === 'ask', close)
  const open = () => { refuse(undefined); choose('ask') }
  // Never queue a stop or a resume for a later connection. A resume is for
  // exactly the stop the owner saw, even if another window acted meanwhile.
  const send = (change: { stop_all: { after_step: boolean } } | { resume_all: { event: number } }) => {
    if (sending.current) return
    sending.current = true
    saving(true)
    refuse(undefined)
    const done = () => {
      sending.current = false
      saving(false)
      askAgain(store, question)
    }
    store.call({ window: change }).then(() => {
      done()
      if (choice) afterYes()
    }, (error: unknown) => {
      done()
      refuse(error instanceof Error ? error.message : 'Couldn’t change work. Check Crew and try again.')
    })
  }
  const chats = answer?.chats ?? []
  const asked = answer?.asked ?? []
  const agent = (id: number) => crew.find((one) => one.id === id)
  const stopped: StoppedView | null = answer?.at == null ? null : {
    at: answer.at,
    agents: [
      ...chats.flatMap((chat) => chat.crew === null || asked.some((one) => one.crew === chat.crew) ? [] : [
        { crew: chat.crew, how: 'ended' as const, was: about(chat), where: null, heard_at: null },
      ]),
      ...asked.map((one) => ({
        crew: one.crew, how: 'asked' as const, was: one.issues.length ? listed(one.issues) : null, where: where(one.place), heard_at: one.heard_at,
      })),
    ],
  }
  const finishing = chats.some((chat) => chat.finishing)
  const asking = choice === 'ask' && answer && (!stopped || finishing)
  // Another window may have stopped everything, or the Mac menu may have
  // opened Crew while stopped. Don't reopen the question on resume.
  useEffect(() => {
    if (choice && answer?.at != null && !finishing && !isSaving) choose('')
  }, [choice, answer?.at, finishing, isSaving, choose])
  const event = answer?.event
  return {
    stopped,
    onStop: open,
    onLetGoOn: () => { if (event != null) send({ resume_all: { event } }) },
    resumeOff: isSaving ? 'Saving…' : finishing ? 'Wait for the current steps to finish.' : event == null ? 'Saving the stop…' : undefined,
    lines: <>
      {problem && <No>{problem}</No>}
      {!asking && refused && <No>{refused}</No>}
      {stopped && chats.length > 0 && (
        <section aria-label="Chats" className="there-list">
          <div className="there-head">
            <StopMark /><h2>Chats</h2>
            {finishing && <Button off={off} onPress={open}>Stop everything…</Button>}
          </div>
          {chats.map((chat) => (
            <div key={chat.chat} className="there-row">
              <div className="crew-line there-columns">
                <strong>{chat.finishing ? 'Finishing this step' : 'Stopped'}</strong>
                <Words>{about(chat)}</Words>
                <Words>{chat.crew === null ? 'Started by Nonlinear' : agent(chat.crew)?.name ?? 'Agent'}</Words>
              </div>
            </div>
          ))}
        </section>
      )}
      {asking && <StopAll
        ends={chats.filter((chat) => chat.finishing).map((chat) => ({
          id: -chat.chat, name: [chat.crew === null ? '' : agent(chat.crew)?.name, about(chat)].filter(Boolean).join(' · '),
          portrait: chat.crew === null ? null : agent(chat.crew)?.portrait ?? null,
        }))}
        asks={asked.map(({ crew: id, place }) => ({ id, name: agent(id)?.name ?? 'Agent', portrait: agent(id)?.portrait ?? null, where: where(place) }))}
        saving={{ isSaving, refused }} off={off} onClose={close}
        onStop={(when) => { send({ stop_all: { after_step: when === 'after_step' } }) }}
      />}
    </>,
  }
}
