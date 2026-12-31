import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import type { Access, PageLine } from './made-of.ts'
import { Answers } from './panel.tsx'

/** What agents can do with a page, from nothing to everything. "Can suggest" comes between the last
    two once a suggestion can be kept beside a page. */
const levels: readonly { id: Access; name: string; note: (agents: string, what: string) => string; done: string }[] = [
  { id: 'none', name: 'Can’t see it', note: (_agents, what) => `Only you can see this ${what}.`, done: 'Your agents can’t see this page now' },
  { id: 'read', name: 'Can read it', note: (agents) => `${agents} can read it. Only you can change it.`, done: 'Your agents can read this page now' },
  { id: 'write', name: 'Can write', note: (agents) => `${agents} can read it and change it.`, done: 'Your agents can now edit this page' },
]

export const accessOf = (page: Pick<PageLine, 'private' | 'only_owner_writes'>): Access => (page.private ? 'none' : page.only_owner_writes ? 'read' : 'write')
export const accessInWords = (access: Access) => levels.find(({ id }) => id === access)?.name ?? ''

const COMPANY = 'Agents send what they read to their AI provider.'

/** What is asked before anything changes: what an agent has read once can't be taken back. */
function askedAbout(from: Access, to: Access, agents: string, inside: number): { title: string; says: string } {
  const pages = counted(inside, 'subpage')
  if (to === 'none') {
    return {
      title: 'Hide this page from your agents?',
      says: `${inside === 0 ? '' : `This also hides its ${pages}. `}Agents can’t find, read, or change it anymore. What an agent has already read stays in its old conversations.`,
    }
  }
  if (from === 'write') return { title: 'Stop agents from changing this page?', says: `They can still read it.${inside === 0 ? '' : ` This also applies to its ${pages}.`}` }
  const opens = inside === 0 ? '' : ` This can also give agents access to its ${pages}. Hidden subpages stay hidden.`
  return to === 'read'
    ? { title: 'Let your agents read this page?', says: `${agents} can find and read it. Only you can change it.${opens} ${COMPANY}` }
    : { title: 'Let your agents change this page?', says: `${agents} can read it and change it.${opens}${from === 'none' ? ` ${COMPANY}` : ''}` }
}

interface SharingProps {
  page: PageLine
  what: 'page' | 'note'
  /** So many pages lie in it. */
  inside: number
  onAccess: (to: Access) => Promise<void>
  returnTo: ReturnTo
  off?: string | undefined
}

/** "Your agents": what they can do with a page, and the question before that changes. `bar` stands in
    the page, and `list` in the window "Share…". */
export function YourAgents({ page, what, inside, onAccess, returnTo, off, look }: SharingProps & { look: 'bar' | 'list' }) {
  const access = accessOf(page)
  const [asked, ask] = useState<Access>()
  const wants = asked === access ? undefined : asked
  const around = useRef<HTMLDivElement>(null)
  // A note lies in a folder, and who sees that is chosen there.
  const choices = what === 'note' ? levels.filter(({ id }) => id !== 'none') : levels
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
          <Choices<Access> {...given} hideLabel look="steps" choices={choices.map(({ id, name, note }) => ({ id, name, note: note(agents, what) }))} />
        </>
      )}
      {wants !== undefined ? (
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
      {problem !== undefined && <Refused what="Access wasn’t changed.">{problem}</Refused>}
    </div>
  )
}

interface ShareProps extends SharingProps {
  /** The name of the project that the page is in. */
  project: string | undefined
  isOpen: boolean
  onClose: () => void
}

/** The window "Share…": who can do what with a page. People come below the agents once a page can be
    shared with them. */
export function Share({ project, isOpen, onClose, ...sharing }: ShareProps) {
  const { page, what, returnTo } = sharing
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
    </Dialog>
  )
}
