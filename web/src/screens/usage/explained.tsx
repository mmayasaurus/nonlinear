import type { ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Popup } from '../../parts/popup.tsx'

/** What a word means, behind a little "i". An explanation of a word never stands in the open:
    whoever knows the word isn't told it again. What costs money, gives rights or puts an account
    at risk is no explanation, and stays in the open. */
export function Explained({ what, children }: { what: string; children: ReactNode }) {
  return (
    <Popup label={what} side="bottom start" button={<Button look="quiet" size="tiny" label={what}>i</Button>}>
      <div className="explained">{children}</div>
    </Popup>
  )
}
