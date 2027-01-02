import { use } from 'react'
import { Around } from '../../screens/shell/around.ts'
import { useBasics, useNotNow } from '../../store/hooks.tsx'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import { canvasHref } from '../../screens/canvas/called.ts'
import { useSaidHere } from '../../screens/panes/said-here.ts'
import { useUndoing } from '../../screens/shell/undoing.tsx'
import { MenuItem, MenuRule } from './offer.tsx'
import { toast } from '../toast.tsx'
import { Destinations, WithDestinations } from './actions.tsx'

export function useTrashCanvas({ id, title }: CanvasRow, after?: () => void) {
  const say = useSaidHere(true)
  const undoing = useUndoing()
  return () => {
    const answer = say({ owner: { trash: [{ kind: 'canvas', id: String(id) }] } }, (events) => {
      if (events) undoing.changed(`“${title}” was moved to Trash.`, events, [])
      after?.()
    })
    undoing.sent(answer)
    answer.catch((why: unknown) => { toast({ text: 'The canvas wasn’t moved to Trash.', note: why instanceof Error ? why.message : String(why), wrong: true, stays: true }) })
  }
}

export type CanvasAction = 'rename' | 'save' | 'send' | 'links' | 'look'

export function CanvasLines({ canvas, act, onTrash, off, readOnly, hasProject, links }: {
  canvas: CanvasRow
  act?: (what: CanvasAction) => void
  onTrash: () => void
  off: string | undefined
  readOnly: string | undefined
  hasProject: boolean
  links?: number
}) {
  const href = canvasHref(canvas.id)
  const open = (what: CanvasAction) => act ? { onAction: () => { act(what) } } : { href: `${href}?panel=${what}` }
  return <WithDestinations page={!!act} href={href}>
    <MenuItem icon="text" off={readOnly} {...open('rename')}>Rename</MenuItem>
    <MenuItem icon="file" off={off} {...open('save')}>Save as…</MenuItem>
    <MenuItem icon="send" off={off} {...open('send')}>Send to…</MenuItem>
    <MenuItem icon="link" off={off} right={links ? String(links) : undefined} {...open('links')}>Linked issues and chats…</MenuItem>
    <MenuItem icon="brush" off={hasProject ? undefined : 'This canvas isn’t in a project.'} {...open('look')}>Colors and fonts…</MenuItem>
    <MenuRule />
    <MenuItem icon="trash" off={off} onAction={onTrash}>Move to Trash</MenuItem>
  </WithDestinations>
}

export function CanvasInList({ canvas }: { canvas: CanvasRow }) {
  if (!use(Around)) return <Destinations href={canvasHref(canvas.id)} />
  return <LiveCanvas canvas={canvas} />
}

function LiveCanvas({ canvas }: { canvas: CanvasRow }) {
  const { copy } = useBasics()
  return <CanvasLines canvas={canvas} off={useNotNow()} onTrash={useTrashCanvas(canvas)}
    readOnly={typeof copy === 'object' && 'backup' in copy ? 'You can only view this backup.' : undefined}
    hasProject={canvas.project !== null} />
}
