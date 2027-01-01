import { issueViews, type Does } from '../../keys.ts'
import { useIsBuilt } from '../shell/around.ts'
import type { AlwaysProps } from '../shell/screen.ts'
import { Shortcuts } from './shortcuts.tsx'

// The lines of the list of screens on which a key counts that leads nowhere by itself. A key that
// is for none of the screens that are there isn't in the list.
const cards = ['/team/:team/issues', '/project/:project/:page?', '/view/:view'] as const
const lists = [...cards, '/mine'] as const
const issues = [...lists, '/issue/:issue'] as const
const needs: Partial<Record<Does, readonly string[]>> = {
  ...Object.fromEntries(issueViews.map(({ key }) => [key, cards])),
  'save-view': cards,
  up: lists, down: lists, open: lists, look: lists, select: lists, 'select-all': lists, 'search-here': cards,
  'move-left': cards, 'move-up': cards, 'move-down': cards, 'move-right': cards,
  status: issues, priority: issues, label: issues, owner: issues,
  send: ['/issue/:issue', '/new'],
  'fill-page': ['/chats'], sidebar: ['/chats'], 'reopen-side-tab': ['/chats'],
  'page-note': ['/docs'],
  // N leaves a note while a page's changes are marked. No page in the window marks them yet, so the
  // list doesn't name it: whoever connects `changed` in docs/live.tsx adds 'read-note': ['/docs'].
  'new-chat': ['/chats'], 'next-chat': ['/chats'], 'chat-model': ['/chats'],
  'chat-effort': ['/chats'], 'chat-find': ['/chats'], 'chat-end': ['/chats'],
}
/** These count everywhere. */
const always: readonly Does[] = ['command', 'shortcuts', 'guide', 'undo', 'back']

/** The list of shortcuts, with the keys of the screens that are there. */
export function LiveShortcuts({ isOpen, onClose, reach, openGuide, sidebarAction }: AlwaysProps) {
  const isBuilt = useIsBuilt()
  const isThere = (does: Does) => does === 'main-sidebar' ? sidebarAction !== undefined
    : always.includes(does) || (needs[does]?.some((address) => isBuilt(address)) ?? reach.some(({ line }) => line.key === does))
  return <Shortcuts isOpen={isOpen} onClose={onClose} isThere={isThere} hasIssue={isBuilt('/issue/:issue')} onGuide={() => { openGuide() }} />
}
