import { Empty } from '../../parts/empty.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Quiet } from '../panes/panes.tsx'

interface GoneProps {
  what: 'file' | 'note'
  /** What somebody was writing in it. It can still be read, and copied. `drop`: what the `useThrowAway`
      of whoever shows this gave. So its Undo stays when the file goes, and when it is there again. */
  writing?: Pick<Drafting, 'drafts' | 'write' | 'throwAway'> & { drop: (name: string) => void }
}

/** Somebody took a file away, or gave it another name, while it was open. */
export function Gone({ what, writing }: GoneProps) {
  return (
    <div className="docs-gone">
      {writing && <YouWereWriting {...writing} gone={() => `in a ${what} that isn’t there any more`} />}
      <Quiet>
        <Empty icon="file" color="mut" title={`This ${what} isn’t there any more`}>
          Another program may have moved it, or given it another name. Look for it at the left.
        </Empty>
      </Quiet>
    </div>
  )
}
