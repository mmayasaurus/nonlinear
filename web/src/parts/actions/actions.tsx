import { use, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { canKeepAddress, normalizeAddress } from '../../screens/command/lately.ts'
import { copyLater } from '../../screens/copying.ts'
import { Around, type FavoriteAction } from '../../screens/shell/around.ts'
import { useTabs, type OpenTabs } from '../../screens/shell/router.tsx'
import { IconButton } from '../button.tsx'
import { Menu, MenuItem, MenuRule } from '../menu.tsx'
import './actions.css'

/** Keep the exact link for opening and copying. A pin leaves out one-time choices. */
export function destinations(href: string, tabs?: OpenTabs, pin?: FavoriteAction, onCopy?: () => void) {
  const off = !canKeepAddress(href) ? 'This page can’t be pinned' : pin ? pin.off : 'Pins aren’t available here'
  return [
    { id: `tab ${href}`, words: 'Open in new tab', icon: 'plus', off: tabs ? undefined : 'Tabs aren’t available here', onDo: () => { tabs?.act({ open: href }) } },
    { id: `pin ${href} ${String(pin?.isOn)}`, words: pin?.isOn ? 'Unpin' : 'Pin to sidebar', icon: 'pin', off, ...(pin && { changes: true as const }), onDo: () => { pin?.toggle() } },
    { id: `link ${href}`, words: 'Copy link', icon: 'link', onDo: onCopy ?? (() => { copyLater('the link', Promise.resolve(href)) }) },
  ] as const
}

export function Destinations({ href, onCopy }: { href: string; onCopy?: (() => void) | undefined }) {
  const tabs = useTabs()
  const pin = use(Around)?.favoriteFor?.(normalizeAddress(href))
  const lines = destinations(href, tabs, pin, onCopy)
  return <>{lines.map((line) => (
    <MenuItem key={line.id} icon={line.icon} off={'off' in line ? line.off : undefined} onAction={line.onDo}>{line.words}</MenuItem>
  ))}</>
}

interface ActionsProps {
  name: string
  href?: string
  children?: ReactNode
  /** Inside a tab or an option the row itself takes the keys. */
  inside?: boolean
  excludeFromTabOrder?: boolean
}

/** Only the open row builds its menu. Keep the trigger in place for Esc and for submenus. */
export function Actions({ name, href, children, inside, excludeFromTabOrder = false }: ActionsProps) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const label = `Actions for ${name}`
  return (
    <span className="row-actions" ref={anchor} data-open={open || undefined} data-takes-press
      onPointerDown={(event) => { event.stopPropagation() }}
      onClick={(event) => { event.stopPropagation() }}>
      {inside ? (
        <span data-action-button aria-hidden="true" title={label} onClick={() => { setOpen(true) }}><Icon name="more" size={16} /></span>
      ) : (
        <IconButton data-action-button excludeFromTabOrder={excludeFromTabOrder} label={label} icon="more" size={26} aria-haspopup="menu" aria-expanded={open} onPress={() => { setOpen(true) }} />
      )}
      {open && <Menu label={label} width={250} isOpen anchor={anchor} onOpenChange={setOpen}
        returnTo={() => anchor.current?.querySelector('button') ?? anchor.current?.closest<HTMLElement>('[data-actions]')}>
        {href && <Destinations href={href} />}
        {href && children && <MenuRule />}
        {children}
      </Menu>}
    </span>
  )
}

export function NewHere({ name, add, off }: { name: string; add: () => void; off: string | undefined }) {
  return <Actions name={name} excludeFromTabOrder><MenuItem icon="plus" off={off} onAction={add}>New issue here</MenuItem></Actions>
}
