import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import type { Access, PageFor, PageLine } from './made-of.ts'
import { Answers } from './panel.tsx'

/** What agents can do with a page, from nothing to everything. */
const levels: readonly { id: Access; name: string; note: (agents: string, what: string) => string; done: string }[] = [
  { id: 'none', name: 'Can’t see it', note: (_agents, what) => `Only you can see this ${what}.`, done: 'Your agents can’t see this page now' },
  { id: 'read', name: 'Can read it', note: (agents) => `${agents} can read it. Only you can change it.`, done: 'Your agents can read this page now' },
  { id: 'suggest', name: 'Can suggest', note: (agents) => `${agents} can read it and suggest changes for you to review.`, done: 'Your agents can suggest changes to this page now' },
  { id: 'write', name: 'Can write', note: (agents) => `${agents} can read it and change it.`, done: 'Your agents can now edit this page' },
]
const some = { id: 'some', name: 'Only some…', note: 'Only the agents you choose can see this page. This can affect subpages too. Agents send what they read to their AI provider.' } as const

export const accessOf = (page: Pick<PageLine, 'private' | 'only_owner_writes' | 'suggests' | 'only_some'>): Access => (page.private ? 'none' : page.only_some ? 'some' : !page.only_owner_writes ? 'write' : page.suggests ? 'suggest' : 'read')
export const accessInWords = (access: Access) => (access === 'some' ? 'Only selected agents have access' : '') || (levels.find(({ id }) => id === access)?.name ?? '')

const COMPANY = 'Agents send what they read to their AI provider.'

/** What is asked before anything changes: what an agent has read once can't be taken back. */
function askedAbout(from: Access, to: Exclude<Access, 'some'>, agents: string, inside: number): { title: string; says: string } {
  const pages = counted(inside, 'subpage')
  if (to === 'none') {
    return {
      title: 'Hide this page from your agents?',
      says: `${inside === 0 ? '' : `This also hides its ${pages}. `}Agents can’t find, read, or change it anymore. What an agent has already read stays in its old conversations.`,
    }
  }
  const opens = inside === 0 ? '' : ` This can also give agents access to its ${pages}. Hidden subpages stay hidden.`
  if (to === 'suggest') return { title: 'Let your agents suggest changes?', says: `${agents} can read it. What they write waits beside the page until you accept it.${from === 'write' ? '' : opens}${from === 'none' ? ` ${COMPANY}` : ''}` }
  if (from === 'write' || from === 'suggest' && to === 'read') return { title: from === 'write' ? 'Stop agents from changing this page?' : 'Stop agents from suggesting changes?', says: `They can still read it.${inside === 0 ? '' : ` This also applies to its ${pages}.`}` }
  return to === 'read'
    ? { title: 'Let your agents read this page?', says: `${agents} can find and read it. Only you can change it.${opens} ${COMPANY}` }
    : { title: 'Let your agents change this page?', says: `${agents} can read it and change it.${opens}${from === 'none' ? ` ${COMPANY}` : ''}` }
}

interface SharingProps {
  page: PageLine
  what: 'page' | 'note'
  /** So many pages lie in it. */
  inside: number
  onAccess: (to: Exclude<Access, 'some'>) => Promise<void>
  /** Lets only some see it. Without it nobody can choose that here. */
  only?: { crew: readonly string[]; agents: readonly PageFor[]; onSet: (agents: PageFor[]) => Promise<void> } | undefined
  returnTo: ReturnTo
  off?: string | undefined
}

/** "Your agents": what they can do with a page, and the question before that changes. `bar` stands in
    the page, and `list` in the window "Share…". */
export function YourAgents({ page, what, inside, onAccess, only, returnTo, off, look }: SharingProps & { look: 'bar' | 'list' }) {
  const access = accessOf(page)
  const [asked, ask] = useState<Access>()
  const wants = asked === access ? undefined : asked
  const around = useRef<HTMLDivElement>(null)
  // A note lies in a folder, and who sees that is chosen there. No suggestions are kept beside a file.
  const choices = what === 'note' ? levels.filter(({ id }) => id !== 'none' && id !== 'suggest') : levels
  /** What is chosen now, which has the focus again once the question has gone. It is looked up on the
      page: when the question goes because it was answered, this still knows only the choice before. */
  const chosen = () => {
    const one = around.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true], input[type=radio]:checked')
    // React Aria's row of buttons hands the first focus from outside to the one that had it last. Only
    // the next one stays where it is put.
    one?.focus()
    return one
  }
  const agents = page.project === null ? 'All your agents' : 'All agents in this project'
  const given = { label: 'Your agents', off, value: wants ?? access, onChange: ask }
  return (
    <div ref={around} className="docs-agents">
      {look === 'bar' ? (
        <div className="docs-agents-bar">
          <h3 aria-hidden="true">Your agents</h3>
          <Segments<Access> {...given} size="medium" choices={choices} />
        </div>
      ) : (
        <>
          <div className="docs-agents-bar">
            <h3 aria-hidden="true">Your agents</h3>
            <small>Now: {accessInWords(access)}</small>
          </div>
          <Choices<Access> {...given} hideLabel look="steps" choices={[
            ...choices.map(({ id, name, note }) => ({ id, name, note: note(agents, what) })),
            ...(only && what === 'page' ? [some] : []),
          ]} />
        </>
      )}
      {only && what === 'page' && (wants === 'some' || (wants === undefined && access === 'some')) ? (
        <OnlySome key={JSON.stringify(only.agents)} {...only} off={off} onSaved={() => { ask(undefined) }} onCancel={access === 'some' ? undefined : () => { ask(undefined) }} returnTo={() => chosen() ?? returnTo()} />
      ) : wants !== undefined && wants !== 'some' ? (
        <Question
          key={wants}
          {...askedAbout(access, wants, agents, inside)}
          name={accessInWords(wants)}
          off={off}
          onSet={() => onAccess(wants)}
          onSaved={() => {
            toast({ text: (levels.find(({ id }) => id === wants)?.done ?? '').replace('page', what), icon: 'check' })
          }}
          onCancel={() => {
            ask(undefined)
          }}
          returnTo={() => chosen() ?? returnTo()}
        />
      ) : look === 'bar' && <small>{agents} have the same access. {COMPANY}</small>}
    </div>
  )
}

const rights = [{ id: 'none', name: 'Can’t see it' }, { id: 'read', name: 'Can read it' }, { id: 'suggest', name: 'Can suggest' }, { id: 'write', name: 'Can write' }] as const

/** Each agent with what it can do. Nothing changes before it is saved: what an agent has read once can't be
    taken back. */
function OnlySome({ crew, agents, onSet, onSaved, onCancel, returnTo, off }: NonNullable<SharingProps['only']> & { onSaved: () => void; onCancel: (() => void) | undefined; returnTo: ReturnTo; off: string | undefined }) {
  // Whoever was retired since the page was read isn't in the list, and isn't chosen again with the others.
  const before = agents.filter(({ agent }) => crew.includes(agent))
  const [chosen, choose] = useState<readonly PageFor[]>(before)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('some')
  const { sent, taken, isOwn } = useSentIt(isSending)
  const isCanceled = useRef(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, () => isCanceled.current || isOwn())
  const of = (name: string) => chosen.find(({ agent }) => agent === name)?.access ?? 'none'
  const isNew = crew.some((name) => of(name) !== (before.find(({ agent }) => agent === name)?.access ?? 'none'))
  return (
    <div ref={box} className="docs-only-some" role="group" aria-label="Page access by agent" tabIndex={-1}>
      <LongList label="Agents" rows={crew} keep={(name) => of(name) !== 'none'}>
        {(shown) => <ul>
          {shown.map((name) => (
            <li key={name} data-key={name}>
              <strong><Words>{name}</Words></strong>
              <Segments label={`Access for ${name}`} choices={rights} value={of(name)} off={off ?? (isSending ? 'Saving…' : undefined)} onChange={(to) => {
                choose([...chosen.filter(({ agent }) => agent !== name), ...(to === 'none' ? [] : [{ agent: name, access: to }])])
              }} />
            </li>
          ))}
        </ul>}
      </LongList>
      {(isNew || onCancel) && <Answers
        sending={isSending ? 'set' : undefined}
        answers={[
          { id: 'set', name: 'Save access', off: off ?? (chosen.length === 0 ? 'Give at least one agent access. To hide the page from everyone else, choose “Can’t see it” under “Your agents”.' : undefined), onPress: () => {
            sent()
            send('some', () => onSet([...chosen]), () => {
              taken()
              toast({ text: 'Only the agents you chose can see this page now', icon: 'check' })
              onSaved()
            })
          } },
          { id: 'cancel', name: 'Cancel', isQuiet: true, onPress: () => {
            isCanceled.current = true
            choose(before)
            onCancel?.()
          } },
        ]}
      />}
      {problem !== undefined && <Refused what="Check who has access before trying again.">{problem}</Refused>}
    </div>
  )
}

interface QuestionProps {
  title: string
  says: string
  /** The choice that it is about. */
  name: string
  onSet: () => Promise<void>
  onSaved: () => void
  onCancel: () => void
  returnTo: ReturnTo
  off: string | undefined
}

function Question({ title, says, name, onSet, onSaved, onCancel, returnTo, off }: QuestionProps) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('set')
  const { sent, taken, isOwn } = useSentIt(isSending)
  const isCanceled = useRef(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, () => isCanceled.current || isOwn())
  return (
    <div ref={box} className="docs-agents-ask" role="group" aria-label={title}>
      <h4><Words>{title}</Words></h4>
      <p><Words>{says}</Words></p>
      <Answers
        sending={isSending ? 'set' : undefined}
        answers={[
          {
            id: 'set',
            name: `Set to “${name}”`,
            off,
            onPress: () => {
              sent()
              send('set', onSet, () => {
                taken()
                onSaved()
              })
            },
          },
          {
            id: 'cancel',
            name: 'Cancel',
            isQuiet: true,
            onPress: () => {
              isCanceled.current = true
              onCancel()
            },
          },
        ]}
      />
      {problem !== undefined && <Refused what="Check who has access before trying again.">{problem}</Refused>}
    </div>
  )
}

interface ShareProps extends SharingProps {
  /** The name of the project that the page is in. */
  project: string | undefined
  isOpen: boolean
  onClose: () => void
  crew: readonly string[]
  deciders: readonly string[]
  onDeciders?: ((agents: string[]) => Promise<void>) | undefined
}

/** The window "Share…": who can do what with a page. People come below the agents once a page can be
    shared with them. */
export function Share({ project, isOpen, onClose, crew, deciders, onDeciders, ...sharing }: ShareProps) {
  const { page, what, returnTo } = sharing
  // Of those that only read, none can decide.
  const mayDecide = accessOf(page) === 'some' ? crew.filter((name) => sharing.only?.agents.some(({ agent, access }) => agent === name && access !== 'read')) : crew
  const place = what === 'note' ? undefined : page.project === null ? 'Page for all projects' : project !== undefined && `Page in ${project}`
  return (
    <Dialog
      title={`Share “${page.name}”`}
      sub={place && <Words>{place}</Words>}
      isOpen={isOpen}
      onClose={onClose}
      returnTo={returnTo}
      note={COMPANY}
      actions={<Button onPress={onClose}>Close</Button>}
    >
      <YourAgents {...sharing} look="list" />
      {onDeciders && what === 'page' && mayDecide.length > 0 && ['suggest', 'write', 'some'].includes(accessOf(page)) && (
        // Whoever was retired since the page was read isn't in the list, and isn't chosen again with the others.
        <Deciders {...{ crew: mayDecide, off: sharing.off }} deciders={deciders.filter((name) => mayDecide.includes(name))} onChange={onDeciders} />
      )}
    </Dialog>
  )
}

function Deciders({ crew, deciders, onChange, off }: { crew: readonly string[]; deciders: readonly string[]; onChange: (agents: string[]) => Promise<void>; off: string | undefined }) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('set')
  return (
    <section className="docs-deciders" aria-labelledby="docs-deciders">
      <h3 id="docs-deciders">Who can decide on suggestions</h3>
      <p>You always can. Agents can’t decide on changes they wrote or helped with.</p>
      <LongList label="Agents" rows={crew} keep={(name) => deciders.includes(name)}>
        {(shown) => <ul>
          {shown.map((name) => (
            <li key={name}>
              <Tick label={name} isSelected={deciders.includes(name)} off={off ?? (isSending ? 'Saving…' : undefined)}
                onChange={(on) => { send('set', () => onChange(on ? [...deciders, name] : deciders.filter((one) => one !== name))) }} />
            </li>
          ))}
        </ul>}
      </LongList>
      {problem !== undefined && <Refused what="Nothing was changed.">{problem}</Refused>}
    </section>
  )
}
