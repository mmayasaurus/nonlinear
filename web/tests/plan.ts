import type { Page } from '@playwright/test'
import type { PlannedRow } from '../src/screens/calendar/moves.ts'
import type { View } from '../src/screens/issues/view.ts'
import type { Edit } from '../src/wire/Edit.ts'
import type { ProjectView } from '../src/wire/ProjectView.ts'

/** Notes where things stand in the very first picture. To call before the page opens. */
export async function noteFirst(page: Page, what: string) {
  await page.addInitScript((selector) => {
    const watching = new MutationObserver(() => {
      const all = [...document.querySelectorAll(selector)]
      if (all.length === 0) return
      watching.disconnect()
      Object.assign(window, { first: all.map((one) => Math.round(one.getBoundingClientRect().x)) })
    })
    watching.observe(document, { childList: true, subtree: true })
  }, what)
  /** What was there first, and what is there now. */
  return () => page.evaluate((selector) => [window.first, [...document.querySelectorAll(selector)].map((one) => Math.round(one.getBoundingClientRect().x))], what)
}

/** What the gallery pages of the calendar and the timeline keep for the tests, see
    `src/gallery/plan.tsx`. */
declare global {
  /** See `noteFirst`. */
  var first: number[]
  var plan: {
    sent: Edit[][]
    opened: string[]
    trashed: string[][]
    rows: readonly PlannedRow[]
    projects: readonly ProjectView[]
    give: (given: { rows?: readonly PlannedRow[]; projects?: readonly ProjectView[]; view?: Partial<View>; off?: string | null }) => void
  }
}
