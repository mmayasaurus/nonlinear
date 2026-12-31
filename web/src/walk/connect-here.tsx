import type { ReactElement } from 'react'
import type { IconName } from '../icons/icons.ts'
import { When } from '../parts/ago.tsx'
import { Button, Lead } from '../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../parts/hanging.ts'
import { Words } from '../parts/long-words.tsx'
import type { Walk } from '../wire/Walk.ts'
import './walk.css'

export interface ConnectHereProps {
  walk: Pick<Walk, 'title'>
  /** Why it is missing right here: "To see this on your phone, connect it once." */
  says: string
  /** What happens then, more quietly. */
  note?: string
  icon?: IconName | ReactElement
  /** `works`: then there is nothing here any more. */
  is: 'missing' | 'works' | { halfSince: number }
  /** Opens the walk right there. */
  onOpen: () => void
  /** Where the focus goes once it works and this is gone. */
  returnTo?: ReturnTo
  off?: string | undefined
}

/** One line where something is missing. It opens the walk right there, and is gone once it works. */
export function ConnectHere(props: ConnectHereProps) {
  return props.is === 'works' ? null : <Missing {...props} />
}

function Missing({ walk: { title }, says, note, icon = 'link', is, onOpen, returnTo, off }: ConnectHereProps) {
  const isHalf = typeof is === 'object'
  return (
    <section ref={useGoesAway<HTMLElement>(returnTo)} className="connect-here" aria-label={title}>
      <span className="connect-icon"><Lead icon={icon} size={26} /></span>
      <div>
        <p><Words>{says}</Words></p>
        {isHalf ? (
          <p>Half done since <When at={is.halfSince} form="plain" />. Nothing uses it yet.</p>
        ) : note !== undefined && <p><Words>{note}</Words></p>}
      </div>
      <Button look="primary" size="tall" onPress={onOpen} off={off}>{isHalf ? `Resume setup for ${title}` : title}</Button>
    </section>
  )
}
