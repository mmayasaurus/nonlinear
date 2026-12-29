import type { PlannedRow } from '../src/screens/calendar/moves.ts'
import type { View } from '../src/screens/issues/view.ts'
import type { Edit } from '../src/wire/Edit.ts'
import type { ProjectView } from '../src/wire/ProjectView.ts'

/** What the gallery pages of the calendar and the timeline keep for the tests, see
    `src/gallery/plan.tsx`. */
declare global {
  var plan: {
    sent: Edit[][]
    opened: string[]
    trashed: string[][]
    rows: readonly PlannedRow[]
    give: (given: { rows?: readonly PlannedRow[]; projects?: readonly ProjectView[]; view?: Partial<View>; off?: string | null }) => void
  }
}
