import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import './table.css'

/** The table of a place that has no issue at all: for `empty` of `Issues`. */
export function NoIssuesYet({ onNew, off }: { onNew: () => void; off?: string | undefined }) {
  return (
    <div className="table-no-issues">
      <Empty title="No issues here yet" icon="table" actions={<Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>}>
        Write down one thing that needs doing. You or an agent can pick it up.
      </Empty>
    </div>
  )
}
