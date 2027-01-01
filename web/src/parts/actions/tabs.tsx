import { useBasics, useStore } from '../../store/hooks.tsx'
import type { OpenTabs } from '../../screens/shell/router.tsx'
import type { Tab } from '../../screens/tabs/history.ts'
import { PaneLines } from '../../screens/tabs/panes.tsx'
import { Keys } from '../keys.tsx'
import { MenuItem, MenuRule } from './offer.tsx'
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
    <Destinations href={href} existing={target.id} />
    <PaneLines id={target.id} />
    <MenuRule />
    <MenuItem icon="sidepanel" onAction={() => { act({ pin: target.id }) }}>{target.pinned ? 'Unpin tab' : 'Pin tab'}</MenuItem>
    <MenuItem icon="window" off={typeof copy === 'object' ? 'You can only open one window for this copy.' : undefined} onAction={() => {
      store.call({ window: { new_window: { address: href } } }).catch((why: unknown) => {
        toast({ text: 'Couldn’t open a new window.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
    }}>Open in new window</MenuItem>
    <MenuRule />
    <MenuItem icon="close" right={!target.pinned && <Keys press={['⌘', 'W']} silent />} onAction={() => { onClose(target.id) }}>Close tab</MenuItem>
    <MenuItem icon="list" off={row.tabs.some((one) => one !== target && !one.pinned) ? undefined : 'No other tabs to close'}
      onAction={() => { act({ others: target.id }) }}>Close other tabs</MenuItem>
    <MenuRule />
    <MenuItem icon="undo" right={<Keys press={['⇧', '⌘', 'T']} silent />} off={row.closed.length ? undefined : 'No closed tabs'}
      onAction={() => { act('reopen') }}>Reopen closed tab</MenuItem>
  </>
}
