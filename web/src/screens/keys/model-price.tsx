import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { When } from '../../parts/ago.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { About } from '../said/about.tsx'
import './model-price.css'

export function PriceHeading() {
  return (
    <span className="price-heading">
      Prices for 1M tokens
      <About what="How model prices work">One million tokens are about 1,400 pages. “In” is what the model reads, “out” is what it writes.</About>
    </span>
  )
}

interface PriceNoteProps {
  words: string
  asOf?: number | null | undefined
  /** Only an ID returned in the company's list, never a typed name. */
  listed?: string | undefined
  company?: string | undefined
}

export function modelPage(company: string | undefined, listed: string | undefined) {
  if (company !== 'openrouter' || !listed) return
  const parts = listed.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return
  return new URL(parts.map(encodeURIComponent).join('/'), 'https://openrouter.ai/').href
}

export function PriceNote({ words, asOf, listed, company }: PriceNoteProps) {
  const href = modelPage(company, listed)
  return (
    <p className="price-note">
      {words}
      {asOf != null && <> · <When at={asOf} form="date" /></>}
      {href && <> <TextLink href={href}>More on OpenRouter ↗</TextLink></>}
    </p>
  )
}

// A right-click belongs to its own line even when another model is selected.
export function useModelMenu() {
  const [target, setTarget] = useState<{ row: HTMLElement; href: string }>()
  const open = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    let at = event.target
    if ('key' in event && at instanceof HTMLInputElement && at.selectionStart === at.selectionEnd) {
      at = document.getElementById(at.getAttribute('aria-activedescendant') ?? '') ?? at
    }
    if (!(at instanceof Element) || !event.currentTarget.contains(at) || event.defaultPrevented) return
    const row = at.closest<HTMLElement>('[data-model-page]')
    const href = row?.dataset['modelPage']
    if (!row || !href) return
    event.preventDefault()
    event.stopPropagation()
    setTarget({ row, href })
  }
  return {
    events: {
      onContextMenuCapture: open,
      onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) open(event)
      },
    },
    menu: target && (
      <Menu label="Model" anchor={{ current: target.row }} side="bottom start" isOpen onOpenChange={(now) => { if (!now) setTarget(undefined) }}>
        <MenuItem href={target.href}>More on OpenRouter ↗</MenuItem>
      </Menu>
    ),
  }
}
