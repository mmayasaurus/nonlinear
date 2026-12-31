import { PageLinks } from '../docs/page-links.tsx'
import { useId, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { PairView } from './made-of.ts'
import { howMany, isOwn, saidKey } from './words.ts'
import './rooms.css'

interface PairHereProps {
  talk: PairView
  faces: (name: string) => string | null | undefined
  /** The name of the owner, for the letter in their portrait. They can write to the two. */
  owner: string
  /** The room of the two. */
  href: string
}

/** The talk of two agents about an issue, on the page of that issue, to read. Whoever wants to
    write to them opens their room. */
export function PairHere({ talk, faces, owner, href }: PairHereProps) {
  const [isOpen, setOpen] = useState(true)
  const id = useId()
  const [a, b] = talk.between
  return (
    <div className="pair-here">
      <div className="pair-here-head">
        <MayBeOff className="pair-here-line" aria-expanded={isOpen} {...(isOpen && { 'aria-controls': id })} again onPress={() => { setOpen(!isOpen) }}>
          <Icon name="chevron" size={13} color="mut" />
          <span className="room-two">{talk.between.map((name) => <Portrait key={name} name={name} face={faces(name)} size={22} silent />)}</span>
          <span><strong><Words>{`${a} and ${b} talk about this`}</Words></strong> <small>{howMany(talk.said.length, 'message')}</small></span>
        </MayBeOff>
        <TextLink look="words" href={href}>Open conversation</TextLink>
      </div>
      {isOpen && (
        <div id={id} className="pair-here-all">
          <ol>
            {talk.said.map((one) => (
              <li key={saidKey(one.id)}>
                <Portrait name={isOwn(one) ? owner : one.by} face={one.outside ? undefined : faces(one.by)} owner={isOwn(one)} size={22} silent />
                <div>
                  <p><strong><Words>{isOwn(one) ? 'You' : one.by}</Words></strong> <small><When at={one.at} form="time" /></small>{one.outside && <> <FromOutside /></>}</p>
                  <PageLinks source={one.id} text={one.text}><Markdown text={one.text} outside={one.outside} /></PageLinks>
                </div>
              </li>
            ))}
          </ol>
          <p className="pair-here-foot">You can see this conversation. Other agents can’t.</p>
        </div>
      )}
    </div>
  )
}
