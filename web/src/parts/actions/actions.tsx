import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { canKeepAddress, normalizeAddress } from '../../screens/command/lately.ts'
import { copyLater } from '../../screens/copying.ts'
import { Around, type FavoriteAction } from '../../screens/shell/around.ts'
import { useTabs, type OpenTabs } from '../../screens/shell/router.tsx'
import { IconButton } from '../button.tsx'
import { Menu } from '../menu.tsx'
import { lineOf as keyOf, type ReturnTo } from '../hanging.ts'
import { MenuItem, MenuRule, offer, useOffer } from './offer.tsx'
import { lineOf, useActionKeys } from './keys.ts'
import './actions.css'

export function isNotice(href: string) {
  return /^\/(inbox|waiting)\?/.test(href) && new URLSearchParams(href.split('?')[1]).has('open')
}

/** Keep the exact link for opening and copying. A pin leaves out one-time choices. */
export function destinations(href: string, tabs?: OpenTabs, pin?: FavoriteAction, onCopy?: () => void, existing?: number) {
  const off = !pin?.isOn && !canKeepAddress(href) ? 'This page can’t be pinned to the sidebar' : pin ? pin.off : 'Sidebar pins aren’t available here'
  return [
    { id: `tab ${href}`, words: 'Open in new tab', icon: 'plus', off: !tabs ? 'Tabs aren’t available here' : !canKeepAddress(href) ? 'This address isn’t available' : undefined, onDo: () => { tabs?.act({ open: href }) } },
    ...(tabs?.beside ? [{ id: `beside ${href}`, words: 'Open beside', icon: 'beside', off: canKeepAddress(href) ? tabs.beside.off : 'This address isn’t available', onDo: () => { tabs.beside?.open(href, existing) } } as const] : []),
    { id: `pin ${href} ${String(pin?.isOn)}`, words: pin?.isOn ? 'Unpin from sidebar' : 'Pin to sidebar', icon: 'pin', off, ...(pin && { changes: true as const }), onDo: () => { pin?.toggle() } } as const,
    { id: `link ${href}`, words: 'Copy link', icon: 'link', onDo: onCopy ?? (() => { copyLater('the link', Promise.resolve(href)) }) },
  ] as const
}

export function Destinations({ href, onCopy, pin: own, existing }: { href: string; existing?: number; pin?: FavoriteAction | undefined; onCopy?: (() => void) | undefined }) {
  const tabs = useTabs()
  const pin = own ?? use(Around)?.favoriteFor?.(normalizeAddress(href))
  const lines = destinations(href, tabs, pin, onCopy, existing)
  return <>{lines.map((line) => (
    <MenuItem key={line.id} icon={line.icon} off={'off' in line ? line.off : undefined} onAction={line.onDo}>{line.words}</MenuItem>
  ))}</>
}

// Page-specific commands lead in a head. A row starts with opening, pinning and copying.
export function WithDestinations({ href, page, children, pin, onCopy }: {
  href: string | undefined
  page: boolean
  children: ReactNode
  pin?: FavoriteAction | undefined
  onCopy?: (() => void) | undefined
}) {
  if (href === undefined) return children
  const links = <Destinations href={href} pin={pin} onCopy={onCopy} />
  if (!children) return links
  return page ? <>{children}<MenuRule />{links}</> : <>{links}<MenuRule />{children}</>
}

interface ActionsProps {
  name: string
  href?: string | undefined
  page?: boolean
  children?: ReactNode
  /** Inside a tab or an option the row itself takes the keys. */
  inside?: boolean
  excludeFromTabOrder?: boolean
  pin?: FavoriteAction | undefined
  label?: string
  menuName?: string
  returnTo?: ReturnTo | undefined
  /** The menu has left and keeps the focus no longer: for a line that puts it somewhere else. */
  onClosed?: (() => void) | undefined
}

interface Open {
  link?: string
  at: HTMLElement
  back: ReturnTo
  closed: () => void
}
const Show = createContext<(open: Open) => void>(() => undefined)

/** Keep the menu outside the scrolling list. A line can disappear while the menu is open. */
export function ActionHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open>()
  const openLink = useCallback((at: HTMLAnchorElement, link: string) => {
    at.focus({ preventScroll: true })
    setOpen({ at, link, back: () => at, closed: () => undefined })
  }, [])
  useActionKeys(openLink)
  const source = useOffer(open?.at) ?? (open?.link ? { name: 'Link actions', lines: <Destinations href={open.link} /> } : undefined)
  useEffect(() => open?.closed, [open])
  if (open && !source) setOpen(undefined)
  return <Show value={setOpen}>
    {children}
    {open && source && <Menu label={source.name} width={250} isOpen anchor={{ current: open.at }}
      returnTo={open.back} onOpenChange={(now) => { if (!now) setOpen(undefined) }}>
      {source.lines}
    </Menu>}
  </Show>
}

/** A list option takes the keys itself. Its dots must not be another focus stop. */
export function ActionDots({ label, open }: { label: string; open: (at: Element) => void }) {
  return <span data-action-button aria-hidden="true" title={label} onClick={(event) => { open(event.currentTarget) }}><Icon name="more" size={16} /></span>
}

export function Actions({ name, href, children, page = false, inside, excludeFromTabOrder = true, pin, label = `Actions for ${name}`, menuName = label, returnTo, onClosed }: ActionsProps) {
  const show = use(Show)
  const [expanded, setExpanded] = useState(false)
  const lines = <WithDestinations href={href} page={page} pin={pin}>{children}</WithDestinations>
  const open = (button: Element) => {
    const at = button.closest<HTMLElement>('[data-offer]')
    if (!at) return
    const row = at.closest<HTMLElement>('[data-actions]') ?? at
    const line = inside && returnTo ? returnTo() : lineOf(row)
    line?.focus({ preventScroll: true })
    const beside = row.nextElementSibling ?? row.previousElementSibling
    const list = row.closest('[role=listbox]')
    const key = keyOf(row)
    setExpanded(true)
    show({
      at, closed: () => { setExpanded(false); onClosed?.() },
      back: () => {
        if (line?.isConnected && keyOf(row) === key) return line
        if (beside instanceof HTMLElement && beside.isConnected) return lineOf(beside)
        return returnTo?.() ?? list?.querySelector<HTMLElement>('[role=option][data-actions]')
      },
    })
  }
  return (
    <span className="row-actions" data-open={expanded || undefined} data-offer ref={offer(menuName, lines)} data-takes-press
      onPointerDown={(event) => { event.stopPropagation() }}
      onClick={(event) => { event.stopPropagation() }}>
      {inside ? (
        <ActionDots label={label} open={open} />
      ) : (
        <IconButton data-action-button excludeFromTabOrder={excludeFromTabOrder} label={label} icon="more" size={26} aria-haspopup="menu" aria-expanded={expanded} onPress={({ target }) => { open(target) }} />
      )}
    </span>
  )
}

export function NewHere({ name, label, add, off }: { name: string; label: string; add: () => void; off: string | undefined }) {
  return <Actions name={name} excludeFromTabOrder><MenuItem icon="plus" off={off} onAction={add}>{label}</MenuItem></Actions>
}
