import type { ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CrewView } from '../../wire/CrewView.ts'

export type Faces = readonly Pick<CrewView, 'name' | 'portrait'>[]

/** The face of somebody of the crew, or of the owner. Their name always stands beside it. */
export function Face({ name, crew, owner, size }: { name: string; crew: Faces; owner?: string; size: number }) {
  return name === 'owner'
    ? <Portrait name={owner ?? 'You'} owner size={size} silent />
    : <Portrait name={name} face={crew.find((one) => one.name === name)?.portrait} size={size} silent />
}

/** Who did what, and about which issue, at the top of a page. */
export function Who({ face, says, children }: { face: ReactNode; says: string; children: ReactNode }) {
  return (
    <div className="who">
      {face}
      <div>
        <p className="who-says"><Words>{says}</Words></p>
        <p className="small">{children}</p>
      </div>
    </div>
  )
}
