import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Finds } from '../../wire/Finds.ts'
import { nameOf } from './hits.ts'
import './short-list.css'

export function MoreFrom({ by, busy, onExpand }: { by: Finds['more_from']; busy: boolean; onExpand: () => void }) {
  return (
    <div className="search-more">
      <LongList label="More results by author" rows={by}>
        {(shown) => shown.map(([author, n]) => <div key={author} data-key={author}><Words>{`${String(n)} more from ${nameOf(author)}`}</Words></div>)}
      </LongList>
      <Button look="text" isPending={busy} onPress={onExpand}>Show them</Button>
    </div>
  )
}
