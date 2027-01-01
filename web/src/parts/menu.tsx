import {
  Children,
  createContext,
  isValidElement,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react'
import { Autocomplete, AutocompleteStateContext, useFilter } from 'react-aria-components/Autocomplete'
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
import { OverlayTriggerStateContext } from 'react-aria-components/Dialog'
import { Popover, type PopoverProps } from 'react-aria-components/Popover'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Separator } from 'react-aria-components/Separator'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Lead } from './button.tsx'
import { reasonOf, restKeys, useHanging, type ReturnTo } from './hanging.ts'
import { useLinks, whereTo } from './link.tsx'
import { Words } from './long-words.tsx'
import type { CanBeOff } from './off.tsx'
import { TickBox } from './tick.tsx'
import './press.ts'
import './pop.css'

interface Place {
  /** Where it opens, seen from what it belongs to. */
  side?: PopoverProps['placement']
  /** Along a wide row, where the pointer opened it. */
  crossOffset?: number
  /** In pixels. */
  width?: number
}

/** For a list that can be searched. */
export interface Searching {
  /** Puts a line to search with at the top, with these words in it. */
  search?: string | undefined
  /** At the right of that line: "Number or words", or `Keys`. */
  searchNote?: ReactNode
  /** What is typed there, each time it changes, and '' each time the list opens. */
  onSearch?: ((typed: string) => void) | undefined
  /** `false`: every line is shown, whatever is typed. For lines that `onSearch` brings,
      from the server for example. Mark in them what was `Found`. */
  filter?: boolean | undefined
  /** What it says when there is no line, such as "Searching…". */
  nothing?: ReactNode
  /** Below the lines, smaller. Tab leads to a link in it. */
  foot?: ReactNode
}

interface ListProps extends Searching {
  /** What the menu is about, for VoiceOver. */
  label: string
  /** The menu's lines: `MenuItem`, `MenuSection`, `MenuRule` and `SubMenu`. */
  children: ReactNode
  /** What stands above the lines, such as a `Segments`. Shift and Tab lead there. */
  head?: ReactNode
}

type MenuProps = ListProps &
  Place & {
    /** `byItself`: nobody closed it. What it hangs on went away, or can't be used any more. */
    onOpenChange?: (isOpen: boolean, byItself?: boolean) => void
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

/** A menu: things to do. Or things to choose, in a `MenuSection` with `value` or `several`. */
export function Menu({
  side = 'bottom end',
  crossOffset = 0,
  width = 220,
  isOpen,
  onOpenChange,
  returnTo,
  ...of
}: MenuProps) {
  const beforeButton = useRef<HTMLSpanElement>(null)
  const anchor = 'anchor' in of ? of.anchor : undefined
  const { open, pop } = useHanging({
    on: () => (anchor ? anchor.current : beforeButton.current?.nextElementSibling),
    isOpen,
    onOpenChange,
    isOff: reasonOf('button' in of ? of.button : undefined) !== undefined,
    returnTo,
  })
  // Focus can still be returning from the previous dialog. Escape belongs to the top menu.
  useLayoutEffect(() => {
    if (!open.isOpen || !anchor) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      const layers = document.querySelectorAll(':is(.veil, .pop):not([data-exiting])')
      const top = layers[layers.length - 1]
      if (top?.getAttribute('data-pop') !== pop['data-pop']) return
      // Inside, the menu and whoever opened it have their own use for it.
      if (event.target instanceof Node && top.contains(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      open.onOpenChange(false)
      // Escape here bypasses the menu's own key handler. Give focus back as soon
      // as the overlay leaves, before the next frame can take it elsewhere.
      if (returnTo) queueMicrotask(() => {
        if (document.activeElement === document.body) pop.restoreFocus({ defaultTarget: null })?.focus({ preventScroll: true })
      })
    }
    window.addEventListener('keydown', escape, true)
    return () => { window.removeEventListener('keydown', escape, true) }
  }, [open, anchor, pop, returnTo])
  return (
    <MenuTrigger {...open}>
      {'button' in of ? (
        <>
          <span ref={beforeButton} hidden />
          {of.button}
        </>
      ) : (
        // React Aria's trigger needs a button. This one is never shown, and nothing finds it.
        <Button aria-label={of.label} style={{ display: 'none' }} />
      )}
      <Popover
        {...pop}
        placement={side}
        crossOffset={crossOffset}
        offset={6}
        style={{ width }}
        {...(anchor && { triggerRef: anchor })}
      >
        <List {...of} startsAtFirst={anchor !== undefined} />
      </Popover>
    </MenuTrigger>
  )
}

interface AloneProps extends ListProps {
  onClose: () => void
  /** Which lines these are, such as the words that they were found for. When it changes, they
      are new lines: none of them is marked any more, whatever was marked before. Without it,
      typing marks the first line. */
  lines?: string
  /** The first line is marked when the lines are new, so that Enter does it. Not for a line
      that changes something at once. */
  startsAtFirst?: boolean
}

/** The lines of a menu by themselves, without a window of their own: for the command menu,
    in a `Dialog` with a `label`. `onClose` comes after something was chosen. */
export function MenuLines({ onClose, ...list }: AloneProps) {
  return (
    <div className="pop-alone">
      <List {...list} onClose={onClose} />
    </div>
  )
}

/** The lines of the menu that a menu beside it belongs to. Nothing once they have gone. */
const MenuAround = createContext<RefObject<HTMLDivElement | null> | null>(null)

interface LinesProps extends ListProps {
  startsAtFirst?: boolean
  lines?: string
  onClose?: () => void
}

// null keeps typeahead in a short menu exactly as it was.
const GroupName = createContext<string | null>(null)

export const findInLongList = (count: number) => count > 12 ? 'Find' : undefined
const noHit = 'Nothing found. Clear the search to see all choices.'

// Count the entries in this menu. A submenu is one entry until it opens.
function entries(children: ReactNode): number {
  let count = 0
  Children.forEach(children, (child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return
    if (child.type === MenuItem || child.type === SubMenu) count++
    else count += entries(child.props.children)
  })
  return count
}

function wordsOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (isValidElement<{ children?: ReactNode }>(node)) return wordsOf(node.props.children)
  return Array.isArray(node) ? node.map(wordsOf).join('') : ''
}

function List({ label, children, head, startsAtFirst = false, lines, onClose, ...searching }: LinesProps) {
  const its = useRef<HTMLDivElement>(null)
  // Filtering or removing choices mustn't take away the field while someone types.
  const [many, setMany] = useState(() => findInLongList(entries(children)) !== undefined)
  const [given, setGiven] = useState(searching.search)
  if (!given && searching.search) setGiven(searching.search)
  const search = given ?? (many ? 'Find' : undefined)
  useLayoutEffect(() => {
    // Some menus build their entries in a component or receive them later.
    if (many) return
    let here = true
    let changes: MutationObserver | undefined
    // React Aria finishes collecting the lines in the first commit.
    queueMicrotask(() => {
      const menu = its.current
      if (!here || !menu) return
      const count = () => {
        if (findInLongList(menu.querySelectorAll('.pop-line').length)) setMany(true)
      }
      changes = new MutationObserver(count)
      changes.observe(menu, { childList: true, subtree: true })
      count()
    })
    return () => {
      here = false
      changes?.disconnect()
    }
  }, [many, lines, search])
  const opened = useEffectEvent(() => searching.onSearch?.(''))
  useEffect(() => {
    opened()
  }, [])
  return (
    <>
      {head && <div className="pop-head"><AnyWords inRow>{head}</AnyWords></div>}
      <Searched {...searching} search={search}>
        <MenuAround value={its}>
          <Lines
            // New lines are a new list. React Aria has no other way to take a mark away, and
            // would mark the first line again as soon as another line comes.
            key={lines}
            ref={its}
            aria-label={label}
            className="pop-lines"
            renderEmptyState={() => <Nothing many={many}>{searching.nothing}</Nothing>}
            {...(startsAtFirst && (!search || lines !== undefined) && { autoFocus: 'first' as const })}
            {...(onClose && { onClose })}
          >
            <GroupName value={many ? '' : null}>{children}</GroupName>
          </Lines>
        </MenuAround>
      </Searched>
    </>
  )
}

/** A list with what stands above and below it: the line to search with, and the foot. */
export function Searched({
  search,
  searchNote,
  onSearch,
  filter = true,
  foot,
  children,
}: Searching & { children: ReactNode }) {
  const { contains } = useFilter({ sensitivity: 'base' })
  return (
    <>
      {search ? (
        <Autocomplete {...(filter && { filter: contains })} {...(onSearch && { onInputChange: onSearch })}>
          <SearchLine words={search} note={searchNote} />
          <Reached>{children}</Reached>
        </Autocomplete>
      ) : (
        children
      )}
      {foot && <div className="pop-foot"><AnyWords>{foot}</AnyWords></div>}
    </>
  )
}

/** Below a line to search with, the keys stay in that line, and no line of the list ever has
    the focus. So if the list scrolls, nothing in it could be reached without the pointer.
    Then Tab gets to the list itself, and the arrow keys and Enter go on there. React Aria
    takes the list out of the way of Tab, and says so anew when it draws. */
export function Reached({ children }: { children: ReactNode }) {
  const search = use(AutocompleteStateContext)
  // The line to search with names the marked line for VoiceOver. After a letter React Aria names
  // the next one half a second later, and if none is marked, never. By then the lines can be new
  // ones: `lines` of `MenuLines`. So a line that is gone isn't named any more.
  useLayoutEffect(() => {
    const named = search?.focusedNodeId ?? null
    if (named !== null && !document.getElementById(named)) search?.setFocusedNodeId(null)
  })
  const [watch] = useState(() => (box: HTMLDivElement | null) => {
    if (!box) return
    let seen: HTMLElement | null = null
    const look = () => {
      // The list can be a new one: `lines` of `MenuLines`.
      const list = box.querySelector<HTMLElement>('.pop-lines')
      if (list !== seen) {
        sizes.disconnect()
        if (list) sizes.observe(list)
        seen = list
      }
      if (!list) return
      const reach = list.scrollHeight > list.clientHeight ? 0 : -1
      if (list.tabIndex !== reach) list.tabIndex = reach
    }
    const sizes = new ResizeObserver(look)
    const changes = new MutationObserver(look)
    changes.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['tabindex'] })
    look()
    return () => {
      sizes.disconnect()
      changes.disconnect()
    }
  })
  return (
    <div ref={watch} className="pop-reached">
      {children}
    </div>
  )
}

export function Nothing({ children, many }: { children: ReactNode; many: boolean }) {
  const search = use(AutocompleteStateContext)
  const empty = search?.inputValue ? noHit : 'No choices available.'
  return <p className="pop-nothing"><AnyWords>{children ?? (many ? empty : 'No matches.')}</AnyWords></p>
}

/** The line to search with, at the top of a menu or a picker. */
function SearchLine({ words, note }: { words: string; note: ReactNode }) {
  const moved = useRef(false)
  return (
    <SearchField className="pop-search" aria-label={words} autoFocus>
      <Icon name="search" size={16} />
      <Input
        placeholder={words}
        onPointerDown={() => { moved.current = false }}
        onBlur={() => { moved.current = false }}
        onInput={() => { moved.current = false }}
        onCompositionStart={() => { moved.current = false }}
        onKeyDownCapture={(event) => {
          // React Aria sends every key on to the list. There, outside of any field, Backspace
          // means "one page back" to WebKit. The list has no use for it.
          if (event.key === 'Backspace') event.stopPropagation()
          // After an arrow, Space ticks the marked choice. While typing, it separates words.
          if (event.key === ' ' && moved.current) {
            const line = event.currentTarget.closest('.pop, .pop-alone')?.querySelector<HTMLElement>('.pop-line[data-focused]')
            if (line?.matches('[role=menuitemcheckbox], [aria-multiselectable=true] [role=option]')) {
              event.preventDefault()
              event.stopPropagation()
              if (!event.repeat) {
                moved.current = false
                line.click()
              }
              return
            }
          }
          moved.current = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey &&
            (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        }}
      />
      <AnyWords inRow>{note}</AnyWords>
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
  /** Where several can be chosen: only a part of what it stands for has it, some of the
      issues that are chosen for example. It isn't one of the `value` then. */
  some?: boolean | undefined
}

/** One line of a menu. In a section where several can be chosen it has a box to tick. The
    keys pass by one that is off, so the reason is always there to read. */
export function MenuItem({ children, text, icon, note, right, some = false, off, href, onAction, ...rest }: MenuItemProps) {
  const around = useLinks()
  // A page of the internet opens outside. Nothing can make the window itself go there.
  const { page, outside } = whereTo(href ?? '')
  const below = off ?? note
  const group = use(GroupName)
  const said = group === null
    ? text ?? (typeof children === 'string' ? children : undefined)
    : [text ?? wordsOf(children), wordsOf(note), off, group].filter(Boolean).join(' ')
  return (
    <Line
      {...rest}
      {...(page !== undefined && { href: page })}
      {...(off !== undefined && { isDisabled: true })}
      className="pop-line"
      textValue={said}
      onAction={() => {
        onAction?.()
        if (outside) around?.openLink(outside.href)
      }}
    >
      {({ selectionMode, isSelected, hasSubmenu }) => (
        <>
          {selectionMode === 'multiple' && <TickBox on={isSelected} some={some && !isSelected} />}
          <Lead icon={icon} />
          <span className="pop-words">
            <AnyWords>{children}</AnyWords>
            {some && !isSelected && <span className="unseen">, only some of them</span>}
            {below && <span className="pop-note"><AnyWords>{below}</AnyWords></span>}
          </span>
          {right !== undefined && <span className="pop-right"><AnyWords inRow>{right}</AnyWords></span>}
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
  /** Before the title: the mark of the issue that the lines are about, for example. */
  icon?: IconName | ReactElement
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
  icon,
  label,
  ...chosen
}: SomeOf<Id> | OneOf<Id> | (SectionBase & { value?: undefined })) {
  const group = use(GroupName)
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
      {title && (
        <Header className={icon ? 'pop-title pop-title-marked' : 'pop-title'}>
          <Lead icon={icon} size={15} />
          <span><Words>{title}</Words></span>
        </Header>
      )}
      <GroupName value={group === null ? null : title ?? label ?? ''}>{children}</GroupName>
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
  /** Told when the menu beside this one opens or closes, however that came about. */
  onOpenChange?: (isOpen: boolean) => void
}

/** A line that opens another menu beside this one. `label` is what the line says. */
export function SubMenu({ label, icon, note, right, off, width = 220, onOpenChange, ...list }: SubMenuProps) {
  return (
    <SubmenuTrigger>
      <MenuItem icon={icon} note={note} right={right} off={off}>
        {label}
      </MenuItem>
      <Beside isOff={off !== undefined} {...{ width, onOpenChange }}>
        <List label={label} {...list} />
      </Beside>
    </SubmenuTrigger>
  )
}

/** The window of a menu beside another one. It closes when its line goes off. */
function Beside({ isOff, width, onOpenChange, children }: Pick<SubMenuProps, 'onOpenChange'> & { isOff: boolean; width: number; children: ReactNode }) {
  const state = use(OverlayTriggerStateContext)
  const isOpen = state?.isOpen === true
  const tell = useEffectEvent(() => { onOpenChange?.(isOpen) })
  useLayoutEffect(() => { tell() }, [isOpen])
  const around = use(MenuAround)
  const close = useEffectEvent(() => {
    if (!state?.isOpen) return
    restKeys()
    state.close()
  })
  useEffect(() => {
    if (isOff) close()
  }, [isOff])
  return (
    <Popover
      className="pop"
      offset={12}
      crossOffset={-7}
      style={{ width }}
      // Asked with the next picture, so everything has to be looked up here: `isOff` would be from
      // before this one closed.
      restoreFocus={({ defaultTarget }) => {
        const menu = around?.current
        // If the menu around it has gone too, or is just going, that one gives the focus back. It
        // knows where to, and whether somebody has gone on.
        if (!menu || menu.closest('[data-exiting]')) return document.body
        const isIn = menu.closest('.pop, .pop-alone')?.contains(defaultTarget) === true
        if (defaultTarget && isIn && !defaultTarget.matches('[aria-disabled=true]')) return defaultTarget
        // The line can't have the focus while it is off, or it is gone. But the menu around it
        // can. React Aria itself would only ask that menu for the line again.
        menu.focus()
        return menu
      }}
    >
      {children}
    </Popover>
  )
}
