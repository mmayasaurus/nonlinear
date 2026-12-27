import { useMemo, useState } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { arrange } from '../screens/issues/arrange.ts'
import { IssueBoard } from '../screens/issues/board.tsx'
import { IssueList } from '../screens/issues/list.tsx'
import { usualView } from '../screens/issues/view.ts'
import { usualLook, useLook } from '../theme/look.ts'
import { known, madeUp, many, today } from './made-up.ts'
import './issues.css'

/** The list and the board of issues, as big as the window: `gallery.html?only=issues`. With
    `layout=board` it is the board, and with `rows=5000` it has so many. */
export function Issues() {
  const from = new URLSearchParams(window.location.search)
  const mode = from.get('mode')
  useLook({ theme: from.get('theme') ?? usualLook.theme, mode: mode === 'dark' ? 'dark' : 'light', font: from.get('font') ?? usualLook.font })
  const count = Number(from.get('rows') ?? 0)
  const [rows] = useState(() => (count > 0 ? many(count) : madeUp))
  const layout = from.get('layout') === 'board' ? 'board' : 'list'
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const groups = useMemo(() => arrange(rows, { ...usualView, layout }, today, known), [rows, layout])
  const props = {
    groups, chosen, known, today, show: usualView.show,
    onChoose: setChosen,
    onOpen: (id: string) => { toast({ text: `This would open ${id}` }) },
    onEdit: () => undefined,
  }
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <main className="gallery-issues" tabIndex={-1}>
        <h1 className="unseen">Gallery: issues</h1>
        {layout === 'board' ? <IssueBoard {...props} /> : <IssueList label="All issues" {...props} />}
      </main>
      <Toasts />
    </LinksProvider>
  )
}
