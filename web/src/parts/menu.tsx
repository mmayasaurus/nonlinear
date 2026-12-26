import type { ReactElement, ReactNode, RefObject } from 'react'
import { Autocomplete, useFilter } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import {
  Menu as Lines,
  MenuItem as Line,
  type MenuItemProps as LineProps,
  MenuSection as Section,
  type MenuSectionProps as SectionProps,
  MenuTrigger,
  SubmenuTrigger,
} from 'react-aria-components/Menu'
import { Popover, type PopoverProps } from 'react-aria-components/Popover'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Separator } from 'react-aria-components/Separator'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { Lead } from './button.tsx'
import { TickBox } from './tick.tsx'
import './pop.css'

interface Place {
  /** Where it opens, seen from what it belongs to. */
  side?: PopoverProps['placement']
  /** In pixels. */
  width?: number
}

interface ListProps {
  /** What the menu is about, for VoiceOver. */
  label: string
  /** The menu's lines: `MenuItem`, `MenuSection`, `MenuRule` and `SubMenu`. */
  children: ReactNode
  /** Puts a line to search with at the top, with these words in it. */
  search?: string | undefined
  /** What stands above the lines, such as a `Segments`. Shift and Tab lead there. */
  head?: ReactNode
}

type MenuProps = ListProps &
  Place & {
    isOpen?: boolean
    onOpenChange?: (isOpen: boolean) => void
  } & (
    | {
        /** What opens it: a `Button` or an `IconButton`. */
        button: ReactElement
      }
    | {
        /** What it hangs on, if no button opens it: a card and a key, for example. Then
            `isOpen` says whether it is open. */
        anchor: RefObject<Element | null>
      }
  )

/** A menu: things to do, or things to choose with `selectionMode` on a `MenuSection`. */
export function Menu({ label, children, search, head, side, width = 220, isOpen, onOpenChange, ...of }: MenuProps) {
  const open = { isOpen, onOpenChange }
  const inside = (
    <List label={label} head={head} search={search}>
      {children}
    </List>
  )
  const place = {
    className: 'pop',
    placement: side ?? 'bottom end',
    offset: 6,
    style: { width },
  } as const
  if ('anchor' in of) {
    return (
      <Popover {...place} {...open} triggerRef={of.anchor} aria-label={label}>
        {inside}
      </Popover>
    )
  }
  return (
    <MenuTrigger {...open}>
      {of.button}
      <Popover {...place}>{inside}</Popover>
    </MenuTrigger>
  )
}

function List({ label, children, search, head }: ListProps) {
  const { contains } = useFilter({ sensitivity: 'base' })
  const lines = (
    <Lines
      aria-label={label}
      className="pop-lines"
      renderEmptyState={() => <p className="pop-nothing">Nothing has this name.</p>}
    >
      {children}
    </Lines>
  )
  return (
    <>
      {head && <div className="pop-head">{head}</div>}
      {search ? (
        <Autocomplete filter={contains}>
          <SearchLine words={search} />
          {lines}
        </Autocomplete>
      ) : (
        lines
      )}
    </>
  )
}

/** The line to search with, at the top of a menu or a picker. */
export function SearchLine({ words }: { words: string }) {
  return (
    <SearchField className="pop-search" aria-label={words} autoFocus>
      <Icon name="search" size={16} />
      <Input
        placeholder={words}
        onKeyDownCapture={(event) => {
          // React Aria sends every key on to the list. There, outside of any field, Backspace
          // means "one page back" to WebKit. The list has no use for it.
          if (event.key === 'Backspace') event.stopPropagation()
        }}
      />
    </SearchField>
  )
}

interface MenuItemProps extends Omit<LineProps, 'className' | 'style' | 'children' | 'aria-label'> {
  children: ReactNode
  /** What it says, for searching and typing ahead, if `children` isn't plain text. */
  text?: string
  icon?: IconName | ReactElement
  /** Smaller, below the words. If the line can't be used now, this says why. */
  note?: ReactNode
  /** At the right: a number, or `Keys`. */
  right?: ReactNode
}

/** One line of a menu. In a section where several can be chosen it has a box to tick. */
export function MenuItem({ children, text, icon, note, right, ...rest }: MenuItemProps) {
  const said = text ?? (typeof children === 'string' ? children : undefined)
  return (
    <Line {...rest} className="pop-line" textValue={said}>
      {({ selectionMode, isSelected, hasSubmenu }) => (
        <>
          {selectionMode === 'multiple' && <TickBox on={isSelected} />}
          <Lead icon={icon} />
          <span className="pop-words">
            {children}
            {note && <span className="pop-note">{note}</span>}
          </span>
          {right !== undefined && <span className="pop-right">{right}</span>}
          {selectionMode === 'single' && isSelected && <Chosen />}
          {hasSubmenu && (
            <span className="pop-right">
              <Icon name="chevron" size={14} />
            </span>
          )}
        </>
      )}
    </Line>
  )
}

/** The mark of the one that is chosen. */
export function Chosen() {
  return (
    <span className="pop-chosen">
      <Icon name="check" size={16} />
    </span>
  )
}

interface MenuSectionProps extends Omit<SectionProps<object>, 'className' | 'style' | 'children' | 'aria-label'> {
  children: ReactNode
  title?: string
  /** For VoiceOver, if it has no title. */
  label?: string
}

/** Lines that belong together. With `selectionMode` they are there to choose from. */
export function MenuSection({ children, title, label, ...rest }: MenuSectionProps) {
  return (
    <Section {...rest} aria-label={title ? undefined : label}>
      {title && <Header className="pop-title">{title}</Header>}
      {children}
    </Section>
  )
}

/** A line between two groups of a menu. */
export function MenuRule() {
  return <Separator className="pop-rule" />
}

interface SubMenuProps extends ListProps {
  /** The line that opens it. */
  icon?: IconName | ReactElement
  right?: ReactNode
  width?: number
}

/** A line that opens another menu beside this one. `label` is what the line says. */
export function SubMenu({ label, icon, right, width = 220, ...list }: SubMenuProps) {
  return (
    <SubmenuTrigger>
      <MenuItem icon={icon} right={right}>
        {label}
      </MenuItem>
      <Popover className="pop" offset={12} crossOffset={-7} style={{ width }}>
        <List label={label} {...list} />
      </Popover>
    </SubmenuTrigger>
  )
}
