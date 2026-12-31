import { useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago } from '../../parts/ago.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { plainWords } from '../../parts/changed.ts'
import { Markdown } from '../../parts/markdown.tsx'
import { toast } from '../../parts/toast.tsx'
import { plainName } from '../files/kinds.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageBeside, Settle } from './made-of.ts'
import { Answers, Panel } from './panel.tsx'
import { pieceInWords, whoIs } from './words.ts'

interface BothProps {
  beside: PageBeside
  face: string | null
  ownerName: string
  onSettle: (how: Settle) => Promise<void>
  returnTo: ReturnTo
  off?: string | undefined
}

const titles = { paragraph: 'paragraph', row: 'row', point: 'point', title: 'title', code: 'block of code' }

/** The owner and somebody else changed the same piece. The owner's words are in the page, and the
    other ones stand beside them until one of three answers is given. */
export function Both({ beside: { id, was, now, text, author, at }, face, ownerName, onSettle, returnTo, off }: BothProps) {
  const [gives, setGives] = useState<Settle>('take')
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('settle')
  const { sent, taken, isOwn } = useSentIt(isSending)
  const box = useGoesAway<HTMLElement>(returnTo, isOwn)
  const title = `You both changed this ${titles[pieceInWords(now ?? text ?? was ?? '')]}`
  const other = author === 'owner' ? 'your other version' : `${whoIs(author)}’s version`
  const after: Record<Settle, { text: string; note: string }> = {
    take: { text: 'Replaced this passage', note: 'Your earlier text is still in Versions.' },
    both: { text: 'Kept both versions', note: 'You can review them on the page.' },
    leave: { text: 'Kept your version', note: 'The other text is still in Versions.' },
  }
  const give = (how: Settle) => {
    setGives(how)
    sent()
    send('settle', () => onSettle(how), () => {
      taken()
      toast({ ...after[how], icon: 'check' })
    })
  }
  return (
    <Panel ref={box} label={title}>
      <h3 className="docs-both-title"><Words>{title}</Words></h3>
      <div className="docs-both" data-beside={id}>
        <Side name="You" about="Current version" text={now} was={was} face={<Portrait name={ownerName} owner size={26} silent />} />
        <Side name={author === 'owner' ? 'You in another window' : whoIs(author)} about={<>Saved <Ago at={at} short /></>} text={text} was={was} face={<Portrait name={author === 'owner' ? ownerName : author} owner={author === 'owner'} face={face} size={26} silent />} />
      </div>
      <div className="docs-both-foot">
        <span><Words>{`Use ${other}?`}</Words></span>
        <Answers<Settle>
          sending={isSending ? gives : undefined}
          answers={[
            { id: 'take', name: 'Use other version', off, onPress: () => { give('take') } },
            { id: 'both', name: 'Keep both', off, onPress: () => { give('both') } },
            { id: 'leave', name: 'Keep mine', off, onPress: () => { give('leave') } },
          ]}
        />
      </div>
      {problem !== undefined && <div className="docs-panel-no"><Refused what="Both versions are still here.">{problem}</Refused></div>}
    </Panel>
  )
}

interface SideProps {
  name: string
  about: ReactNode
  text: string | null
  was: string | null
  face: ReactNode
}

function Side({ name, about, text, was, face }: SideProps) {
  return (
    <section aria-label={name}>
      <div className="docs-about-who">
        {face}
        <span>
          <strong><Words>{name}</Words></strong>
          <small>{about}</small>
        </span>
      </div>
      {text === null ? (
        <p className="docs-about-note">Took it out.</p>
      ) : (
        <div className="page-text">
          {/* What each of them wrote is marked against what stood there before both. A row alone is
              no table, so only its words are shown. */}
          {pieceInWords(text) === 'row' ? <p><Words>{plainName(plainWords(text))}</Words></p> : <Markdown text={text} places={[{ line: 0, was, now: text, shows: 'new' }]} />}
        </div>
      )}
    </section>
  )
}
