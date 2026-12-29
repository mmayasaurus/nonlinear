import { useState, type ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { StatusMark } from '../../../icons/marks.tsx'
import { useClock, When, when } from '../../../parts/ago.tsx'
import { MayBeOff } from '../../../parts/button.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Rows } from '../../parts/screen.tsx'
import { sayWell, type NewsLine } from './lines.ts'

export interface Away {
  /** When the owner was last here. It stays the same for as long as this visit lasts. */
  since: number
  look: readonly NewsLine[]
  well: readonly NewsLine[]
}

/** What happened while nobody looked. What may need a look stands there, and what went well is
    one line that opens. */
export function WhileAway({ since, look, well, line }: Away & { line: (one: NewsLine) => ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const isToday = useClock((now) => when(since, now, 'on') === 'today')
  return (
    <section className="away" aria-label="While you were away">
      <h2>While you were away <span>since <When at={since} form={isToday ? 'time' : 'at'} /></span></h2>
      {look.length > 0 && (
        <>
          <h3>{look.length} may need a look</h3>
          <Rows>{look.map(line)}</Rows>
        </>
      )}
      {well.length > 0 && (
        <>
          <Goes>
            <MayBeOff className="row went-well" aria-expanded={isOpen} onPress={() => { setOpen(!isOpen) }} again>
              <StatusMark kind="done" size={22} silent />
              <span className="row-words"><span className="row-what">{well.length} went well</span><span className="small">{sayWell(well)}</span></span>
              <Icon name="chevron" size={19} color="mut" />
            </MayBeOff>
          </Goes>
          {isOpen && <Rows>{well.map(line)}</Rows>}
        </>
      )}
    </section>
  )
}
