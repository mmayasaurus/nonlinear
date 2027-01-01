import { createContext, use, useId, useLayoutEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import type { Command, CommandGroup } from '../../screens/command/commands.tsx'
import { useGo } from '../../screens/shell/router.tsx'
import { MenuItem as Line, MenuRule as Rule, MenuSection as Section, SubMenu as Beside } from '../menu.tsx'

interface Offer {
  name: string
  lines: ReactNode
}

// The list owns the callbacks. Only the open menu needs to follow changes to its row.
const offers = new WeakMap<Element, Offer>()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function offer(name: string, lines: ReactNode) {
  return (at: HTMLElement | null) => {
    if (!at) return
    offers.set(at, { name, lines })
    for (const update of listeners) update()
    return () => {
      offers.delete(at)
      for (const update of listeners) update()
    }
  }
}

export function useOffer(at: Element | undefined) {
  return useSyncExternalStore(subscribe, () => at && offers.get(at))
}

type Add = (id: string, command: Command) => () => void
const Collect = createContext<Add | null>(null)

// In the command menu the same lines contribute searchable commands, including disabled ones.
export function MenuItem(props: ComponentProps<typeof Line>) {
  const add = use(Collect)
  return add ? <Register {...props} add={add} /> : <Line {...props} />
}

function Register({ add, children, text, icon, href, off, onAction }: ComponentProps<typeof Line> & { add: Add }) {
  const key = useId()
  const go = useGo()
  const words = text ?? (typeof children === 'string' ? children : '')
  useLayoutEffect(() => add(key, {
    id: 'focused ' + key + ' ' + words, words, icon: icon ?? 'point', off,
    ...(onAction && { changes: true as const }),
    onDo: () => { onAction?.(); if (href) go.to(href) },
  }), [add, key, words, icon, off, onAction, href, go])
  return null
}

/** The command menu opens the same choices from the focused line. */
export function SubMenu({ onAction, ...props }: ComponentProps<typeof Beside> & { onAction?: () => void }) {
  if (!use(Collect)) return <Beside {...props} />
  return onAction ? <MenuItem icon={props.icon} off={props.off} onAction={onAction}>{props.label}</MenuItem> : props.children
}

export function MenuRule() {
  return use(Collect) ? null : <Rule />
}

export function MenuSection({ title, children }: { title: string; children: ReactNode }) {
  return use(Collect) ? children : <Section title={title}>{children}</Section>
}

export function useFocusedCommands(at: Element | undefined) {
  const source = useOffer(at)
  const [commands, setCommands] = useState<readonly Command[]>([])
  const [add] = useState<Add>(() => {
    const all = new Map<string, Command>()
    return (id: string, command: Command) => {
      all.set(id, command)
      setCommands([...all.values()])
      return () => {
        all.delete(id)
        setCommands([...all.values()])
      }
    }
  })
  const group: CommandGroup | undefined = source && { title: source.name, commands }
  return { group, collect: source && <Collect value={add}>{source.lines}</Collect> }
}
