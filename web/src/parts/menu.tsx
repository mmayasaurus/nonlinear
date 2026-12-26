import { useRef, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Autocomplete, useFilter } from 'react-aria-components/Autocomplete'
import { Button } from 'react-aria-components/Button'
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
import { focusAfter, useHanging, type ReturnTo } from './hanging.ts'
import type { CanBeOff } from './off.tsx'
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
    onOpenChange?: (isOpen: boolean) => void
    /** Where the focus goes if what had it before is gone. Without it: the page itself. */
    returnTo?: ReturnTo
  } & (
    | {
        /** What opens it: a `Button` or an `IconButton`. */
        button: ReactElement
        isOpen?: boolean
      }
    | {
        /** What it hangs on, if no button opens it: a card and a key, for example. */
        anchor: RefObject<Element | null>
        isOpen: boolean
      }
  )

/** A menu: things to do, or things to choose with `selectionMode` on a `MenuSection`. */
export function Menu({
  side = 'bottom end',
  width = 220,
  isOpen,
  onOpenChange,
  returnTo,
  ...of
}: MenuProps) {
  const beforeButton = useRef<HTMLSpanElement>(null)
  const anchor = 'anchor' in of ? of.anchor : undefined
  const open = useHanging({
    on: () => (anchor ? anchor.current : beforeButton.current?.nextElementSibling),
    isOpen,
    onOpenChange,
  })
  const { label, children, search, head } = of
  return (
    <MenuTrigger {...open}>
      {'button' in of ? (
        <>
          <span ref={beforeButton} hidden />
          {of.button}
        </>
      ) : (
        // React Aria's trigger needs a button. This one is never shown, and nothing finds it.
        <Button aria-label={label} style={{ display: 'none' }} />
      )}
      <Popover
        className="pop"
        placement={side}
        offset={6}
        style={{ width }}
        restoreFocus={focusAfter(returnTo)}
        {...(anchor && { triggerRef: anchor })}
      >
        <List label={label} head={head} search={search} startsAtFirst={anchor !== undefined}>
          {children}
        </List>
      </Popover>
    </MenuTrigger>
  )
}

function List({ label, children, search, head, startsAtFirst = false }: ListProps & { startsAtFirst?: boolean }) {
  const { contains } = useFilter({ sensitivity: 'base' })
  const lines = (
    <Lines
      aria-label={label}
      className="pop-lines"
      renderEmptyState={() => <p className="pop-nothing">Nothing has this name.</p>}
      {...(startsAtFirst && !search && { autoFocus: 'first' as const })}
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

interface MenuItemProps
  extends Omit<LineProps, 'className' | 'style' | 'children' | 'aria-label'>, CanBeOff {
  children: ReactNode
  /** What it says, for searching and typing ahead, if `children` isn't plain text. */
  text?: string
  icon?: IconName | ReactElement
  /** Smaller, below the words. While the line is off, the reason stands there instead. */
  note?: ReactNode
  /** At the right: a number, or `Keys`. */
  right?: ReactNode
}

/** One line of a menu. In a section where several can be chosen it has a box to tick. The
    keys pass by one that is off, so the reason is always there to read. */
export function MenuItem({ children, text, icon, note, right, off, ...rest }: MenuItemProps) {
  const below = off ?? note
  const said = text ?? (typeof children === 'string' ? children : undefined)
  return (
    <Line {...rest} {...(off !== undefined && { isDisabled: true })} className="pop-line" textValue={said}>
      {({ selectionMode, isSelected, hasSubmenu }) => (
        <>
          {selectionMode === 'multiple' && <TickBox on={isSelected} />}
          <Lead icon={icon} />
          <span className="pop-words">
            {children}
            {below && <span className="pop-note">{below}</span>}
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

interface SectionBase {
  children: ReactNode
  title?: string
  /** For VoiceOver, if it has no title. */
  label?: string
}

interface OneOf<K> extends SectionBase {
  several?: false
  /** The `id` of the line that is chosen. One always is, once there is one. */
  value: K | null
  onChange: (value: K) => void
}

interface SomeOf<K> extends SectionBase {
  several: true
  /** The `id`s of the lines that are chosen. One that has no line here stays in it. */
  value: readonly K[]
  onChange: (value: K[]) => void
}

type Id = string | number

/** Lines that belong together. With `value` and `onChange` they are there to choose from. */
export function MenuSection<K extends Id>(props: SomeOf<K>): ReactElement
// Both in one, and TypeScript can't tell what K is.
// eslint-disable-next-line @typescript-eslint/unified-signatures
export function MenuSection<K extends Id>(props: OneOf<K>): ReactElement
export function MenuSection(props: SectionBase): ReactElement
export function MenuSection({
  children,
  title,
  label,
  ...chosen
}: SomeOf<Id> | OneOf<Id> | (SectionBase & { value?: undefined })) {
  let chooses: Partial<SectionProps<object>> = {}
  if (chosen.value !== undefined) {
    const { value } = chosen
    const ids = value === null ? [] : [value].flat()
    chooses = {
      selectionMode: chosen.several ? 'multiple' : 'single',
      disallowEmptySelection: !chosen.several,
      selectedKeys: ids,
      onSelectionChange: (keys) => {
        // React Aria says "all" where everything can be chosen with one key. Not in a section.
        const now = keys === 'all' ? ids : [...keys]
        if (chosen.several) chosen.onChange(now)
        else if (now[0] !== undefined) chosen.onChange(now[0])
      },
    }
  }
  return (
    <Section {...chooses} aria-label={title ? undefined : label}>
      {title && <Header className="pop-title">{title}</Header>}
      {children}
    </Section>
  )
}

/** A line between two groups of a menu. */
export function MenuRule() {
  return <Separator className="pop-rule" />
}

interface SubMenuProps extends ListProps, CanBeOff {
  /** The line that opens it. */
  icon?: IconName | ReactElement
  /** Smaller, below the words of that line. */
  note?: ReactNode
  right?: ReactNode
  width?: number
}

/** A line that opens another menu beside this one. `label` is what the line says. */
export function SubMenu({ label, icon, note, right, off, width = 220, ...list }: SubMenuProps) {
  return (
    <SubmenuTrigger>
      <MenuItem icon={icon} note={note} right={right} off={off}>
        {label}
      </MenuItem>
      <Popover className="pop" offset={12} crossOffset={-7} style={{ width }}>
        <List label={label} {...list} />
      </Popover>
    </SubmenuTrigger>
  )
}
