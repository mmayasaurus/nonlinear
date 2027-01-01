import { When } from '../../parts/ago.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { Hit } from '../../wire/Hit.ts'
import { saidBy } from './hits.ts'
import { useLook } from './look.ts'

/** A line of the shared brain that is for no project stands on no page yet. So Search shows all of
    it in a small window. */
export function FactInFull({ hit, onClose }: { hit: Hit | Pick<Hit, 'id'>; onClose: () => void }) {
  const page = useLook({ window: { brain: { project: null, before: Number(hit.id) + 1, limit: 1 } } }, { parts: ['brain'] })
  const line = page?.answer?.lines[0]
  const isIt = String(line?.id) === hit.id
  return (
    <Dialog isOpen onClose={onClose} title={'kind' in hit ? saidBy(hit) ?? 'From the shared brain' : 'Decision'} sub={'at' in hit ? <When at={hit.at} form="at" /> : isIt && line && <When at={line.at} form="at" />} close="Close">
      {isIt && line ? (
        <>
          <Markdown text={line.text} outside={line.outside} />
          {line.reported && <p>An agent relayed this answer. You haven’t confirmed it yet.</p>}
        </>
      ) : (
        <p role="status">{page?.problem ?? (page?.answer ? 'This entry is no longer in the shared brain.' : 'Looking up the entry…')}</p>
      )}
    </Dialog>
  )
}
