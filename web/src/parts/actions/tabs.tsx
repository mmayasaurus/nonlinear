import { useBasics, useStore } from '../../store/hooks.tsx'
import type { OpenTabs } from '../../screens/shell/router.tsx'
import type { Tab } from '../../screens/tabs/history.ts'
import { Keys } from '../keys.tsx'
import { MenuItem, MenuRule } from '../menu.tsx'
import { toast } from '../toast.tsx'
import { Destinations } from './actions.tsx'

export function TabLines({ target, href, row, act, onClose }: Pick<OpenTabs, 'row' | 'act'> & {
  target: Tab
  href: string
  onClose: (id: number) => void
}) {
  const store = useStore()
  const { copy } = useBasics()
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="sidepanel" onAction={() => { act({ pin: target.id }) }}>{target.pinned ? 'Stop keeping at the left' : 'Keep at the left'}</MenuItem>
    <MenuItem icon="window" off={typeof copy === 'object' ? 'This copy has one window' : undefined} onAction={() => {
      store.call({ window: { new_window: { address: href } } }).catch((why: unknown) => {
        toast({ text: 'No new window was opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
    }}>Open in a window of its own</MenuItem>
    <MenuRule />
    <MenuItem icon="close" right={!target.pinned && <Keys press={['⌘', 'W']} silent />} onAction={() => { onClose(target.id) }}>Close</MenuItem>
    <MenuItem icon="list" off={row.tabs.some((one) => one !== target && !one.pinned) ? undefined : 'No other tabs to close'}
      onAction={() => { act({ others: target.id }) }}>Close the others</MenuItem>
    <MenuRule />
    <MenuItem icon="undo" right={<Keys press={['⇧', '⌘', 'T']} silent />} off={row.closed.length ? undefined : 'No closed tabs'}
      onAction={() => { act('reopen') }}>Bring back the last one</MenuItem>
  </>
}
