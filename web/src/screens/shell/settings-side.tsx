import { Actions } from '../../parts/actions/actions.tsx'
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Link } from 'react-aria-components/Link'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { Broke } from './broke.tsx'
import {
  entryFor,
  findSettings,
  type OnShiftAgent,
  type SettingHit,
  type SettingsGroup,
  type SettingsOther,
} from './settings-find.ts'
import { Count, Edge, RovingLink, ShiftGroup, type SideFold, useSmallWindow } from './sidebar.tsx'

export interface WaitingFoot {
  href: string
  /** Static count (for gallery/tests). */
  count?: number | undefined
  /** Live count hook (for Shell), wrapped in its own error boundary. */
  useCount?: (() => number | undefined) | undefined
}

export interface SettingsSideProps {
  /** Optional area heading under "Back to app" (omitted for SettingsToday; set for split areas). */
  title?: string | undefined
  /** Accessible name for the navigation landmark. Defaults to `title` or "Settings". */
  label?: string | undefined
  /** Groups of pages to list, each with its searchable settings. */
  groups: readonly SettingsGroup[]
  /** Optional wider set of groups to search across (e.g. both Preferences and Crew once split). */
  searchGroups?: readonly SettingsGroup[] | undefined
  /** Address of the currently open page. */
  current: string
  /** Optional cross-area link below the groups (e.g. "Crew and accounts" from Preferences). */
  other?: SettingsOther | undefined
  /** Leaves settings to where one was before, or to the first screen. */
  onBack: () => void
  /** Called when a search hit is chosen. `fromLink` is true when activated via the hit `<Link>`. */
  onChoose?: ((hit: SettingHit, fromLink: boolean) => void) | undefined
  /** Optional initial query (for gallery states and tests). */
  initialQuery?: string | undefined
  /** "Waiting on you" entry at the foot. */
  waiting?: WaitingFoot | undefined
  /** Agents currently on shift, shown under "Waiting on you". */
  onShift?: { agents: readonly OnShiftAgent[]; fold: SideFold; stopped?: boolean }
  /** Width and resize handler from Shell, shared with the main sidebar. */
  width?: number | undefined
  isUsual?: boolean | undefined
  onWidth?: ((width: number | undefined, isDone: boolean) => void) | undefined
}

/** The settings left list that takes the place of the main sidebar while on a settings page:
    "Back to app", "Find a setting", grouped pages (with optional cross-area link), and at its
    foot "Waiting on you" and the agents on shift. */
export function SettingsSide({
  title,
  label,
  groups,
  searchGroups,
  current,
  other,
  onBack,
  onChoose,
  initialQuery = '',
  waiting,
  onShift,
  width,
  isUsual,
  onWidth,
}: SettingsSideProps) {
  const idPrefix = useId()
  const isSmall = useSmallWindow()
  const [query, setQuery] = useState(initialQuery)
  const [activeHit, setActiveHit] = useState(0)
  const [focusedHref, setFocusedHref] = useState<string>()
  const [lastCurrent, setLastCurrent] = useState(current)
  if (lastCurrent !== current) {
    setLastCurrent(current)
    setFocusedHref(undefined)
    setQuery('')
    setActiveHit(0)
  }

  const searchRef = useRef<HTMLInputElement>(null)
  const hitsListRef = useRef<HTMLUListElement>(null)
  const groupsRef = useRef<HTMLDivElement>(null)
  const waitingRef = useRef<HTMLAnchorElement>(null)

  const trimmed = query.trim()
  const isSearching = trimmed !== ''
  const mark = trimmed.replace(/[-/]+/g, ' ')
  const hits = useMemo(() => findSettings(searchGroups ?? groups, trimmed), [searchGroups, groups, trimmed])
  const safeHit = hits.length === 0 ? -1 : Math.min(activeHit, hits.length - 1)
  const hitsId = `${idPrefix}-hits`
  const hitId = (index: number) => `${idPrefix}-hit-${String(index)}`

  // A page behind another one has no entry. While it is open, that other one is marked.
  const listed = useMemo(() => groups.map((group) => ({ ...group, pages: group.pages.filter(({ behind }) => behind === undefined) })), [groups])
  const marked = entryFor(groups, current)
  // All navigable links in the page list, in order, for arrow navigation and roving tabindex.
  const allHrefs = useMemo(
    () => [...listed.flatMap((group) => group.pages.map((page) => page.href)), ...(other ? [other.href] : [])],
    [listed, other],
  )
  const tabHref =
    focusedHref !== undefined && allHrefs.includes(focusedHref)
      ? focusedHref
      : allHrefs.includes(marked)
        ? marked
        : allHrefs[0]

  const clearSearch = () => {
    setQuery('')
    setActiveHit(0)
  }

  const chooseHit = (hit: SettingHit, fromLink: boolean) => {
    if (hit.href === current) clearSearch()
    onChoose?.(hit, fromLink)
  }

  const moveHit = (next: number) => {
    setActiveHit(next)
    hitsListRef.current?.querySelectorAll<HTMLElement>('a')[next]?.scrollIntoView({ block: 'nearest' })
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' && hits.length > 0) {
      event.preventDefault()
      moveHit(Math.min(hits.length - 1, safeHit + 1))
    } else if (event.key === 'ArrowUp' && hits.length > 0) {
      event.preventDefault()
      moveHit(Math.max(0, safeHit - 1))
    } else if (event.key === 'Enter' && safeHit >= 0) {
      const hit = hits[safeHit]
      if (!hit) return
      event.preventDefault()
      chooseHit(hit, false)
    }
  }

  // Runs in capture phase so Enter on a focused hit runs before React Aria Link's press/navigation
  // moves focus to the new page (which would otherwise cancel `onPress` when the key is held).
  const onHitsKeyDownCapture = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.nativeEvent.isComposing) return
    const links = [...event.currentTarget.querySelectorAll<HTMLElement>('a')]
    const at = links.findIndex((link) => link === document.activeElement)
    if (at < 0) return
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      const hit = hits[at]
      if (!hit) return
      event.preventDefault()
      event.stopPropagation()
      chooseHit(hit, false)
      return
    }
    const next =
      event.key === 'ArrowDown'
        ? Math.min(links.length - 1, at + 1)
        : event.key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? links.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    setActiveHit(next)
    links[next]?.focus()
    links[next]?.scrollIntoView({ block: 'nearest' })
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const links = [...event.currentTarget.querySelectorAll<HTMLElement>('a[data-setting-nav]')]
    const at = links.findIndex((link) => link === document.activeElement)
    if (at < 0) return
    const next =
      event.key === 'ArrowDown'
        ? Math.min(links.length - 1, at + 1)
        : event.key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? links.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    const dest = links[next]
    if (!dest) return
    const href = dest.dataset['href']
    if (href !== undefined) setFocusedHref(href)
    dest.focus()
    dest.scrollIntoView({ block: 'nearest' })
  }

  const onSideKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return
    // If focus is in search hits (or elsewhere in the settings sidebar) while a search is active,
    // Esc empties the search first and returns focus to "Find a setting".
    if (event.key === 'Escape' && query !== '') {
      event.preventDefault()
      clearSearch()
      searchRef.current?.focus()
    }
  }

  const landmark = label ?? (title !== undefined && title !== '' ? title : 'Settings')
  const hasFoot = waiting !== undefined || (onShift !== undefined && (onShift.stopped === true || onShift.agents.length > 0))

  return (
    <nav
      id="sidebar"
      className="side-frame"
      aria-label={landmark}
      style={width !== undefined ? { width } : undefined}
    >
      <div className="set-side" onKeyDown={onSideKeyDown}>
        <div className="set-side-top">
          <Pressed className="set-side-back" onPress={onBack}>
            <span className="set-side-back-icon" aria-hidden="true">
              <Icon name="chevron" size={13} />
            </span>
            <span>Back to app</span>
          </Pressed>
          {title !== undefined && title !== '' && (
            <p className="set-side-title">
              <Words>{title}</Words>
            </p>
          )}
          <SearchField
            className="set-side-find"
            aria-label="Find a setting"
            value={query}
            onChange={(next) => {
              setQuery(next)
              setActiveHit(0)
            }}
          >
            <Icon name="search" size={15} color="mut" />
            <Input
              ref={searchRef}
              placeholder="Find a setting"
              aria-activedescendant={isSearching && safeHit >= 0 ? hitId(safeHit) : undefined}
              aria-controls={isSearching && hits.length > 0 ? hitsId : undefined}
              onKeyDown={onSearchKeyDown}
            />
            {query !== '' && (
              <Pressed className="set-side-find-clear">
                <Icon name="close" size={13} />
              </Pressed>
            )}
          </SearchField>
        </div>

        <div className="set-side-scroll">
          {/* Status stays mounted from the start so screen readers announce result counts when they appear. */}
          <div
            className="set-side-hits"
            role={isSearching ? 'group' : undefined}
            aria-label={isSearching ? 'Search results' : undefined}
          >
            <p className={isSearching ? 'set-side-hits-count' : 'unseen'} role="status">
              {isSearching ? (hits.length === 0 ? 'Nothing found' : `${String(hits.length)} found`) : ''}
            </p>
            {isSearching && hits.length > 0 && (
              <ul id={hitsId} ref={hitsListRef} className="set-side-hits-list" onKeyDownCapture={onHitsKeyDownCapture}>
                {hits.map((hit, index) => {
                  const isActive = index === safeHit
                  return (
                    <li key={hit.key}>
                      <RovingLink
                        id={hitId(index)}
                        href={hit.href + (hit.choices ?? '')}
                        className="set-side-hit"
                        data-active={isActive || undefined}
                        aria-current={isActive ? 'true' : undefined}
                        tabStop={isActive}
                        onFocus={() => {
                          setActiveHit(index)
                        }}
                        onPress={(event) => {
                          if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
                          chooseHit(hit, true)
                        }}
                      >
                        <span className="set-side-hit-name">
                          <Title lines={1} found={mark}>
                            {hit.name}
                          </Title>
                        </span>
                        <span className="set-side-hit-way">
                          <Title lines={1} found={mark}>
                            {hit.way}
                          </Title>
                        </span>
                      </RovingLink>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          {isSearching && <hr className="set-side-rule" />}

          <div
            ref={groupsRef}
            className="set-side-groups"
            data-dimmed={isSearching || undefined}
            onKeyDown={onListKeyDown}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setFocusedHref(undefined)
            }}
          >
            {listed.map((group, groupIndex) => {
              const headingId = `${idPrefix}-group-${String(groupIndex)}`
              return (
                <div key={group.title} className="set-side-group" role="group" aria-labelledby={headingId}>
                  <h2 id={headingId} className="set-side-label">
                    <Words>{group.title}</Words>
                  </h2>
                  <ul className="set-side-list">
                    {group.pages.map((page) => {
                      const isHere = !isSearching && page.href === marked
                      return (
                        <li data-actions key={page.id}>
                          <RovingLink
                            href={page.href}
                            className="set-side-entry"
                            // `true` is for the entry of the page before this one: it isn't the page itself.
                            aria-current={isHere ? (page.href === current ? 'page' : 'true') : undefined}
                            tabStop={page.href === tabHref}
                            data-setting-nav=""
                            data-href={page.href}
                            onFocus={() => {
                              setFocusedHref(page.href)
                            }}
                            onPress={(event) => {
                              if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
                              if (page.href === current && query !== '') clearSearch()
                            }}
                          >
                            <Words>{page.name}</Words>
                          </RovingLink>
                          <Actions excludeFromTabOrder name={page.name} href={page.href} />
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
            {other && (
              <div data-actions className="set-side-other-wrap">
                <RovingLink
                  href={other.href}
                  className="set-side-entry set-side-other"
                  tabStop={other.href === tabHref}
                  data-setting-nav=""
                  data-href={other.href}
                  onFocus={() => {
                    setFocusedHref(other.href)
                  }}
                >
                  <Icon name={other.icon} size={16} color="mut" />
                  <span className="set-side-other-name">
                    <Words>{other.name}</Words>
                  </span>
                  <Icon name="chevron" size={14} color="mut" />
                </RovingLink>
                <Actions excludeFromTabOrder name={other.name} href={other.href} />
              </div>
            )}
          </div>
        </div>

        <div
          className={hasFoot ? 'set-side-foot' : undefined}
          hidden={!hasFoot}
          role="group"
          aria-label={waiting ? 'Waiting on you and agents on shift' : 'Agents on shift'}
        >
          {waiting && (
            <div data-actions className="set-side-other-wrap">
              <Link ref={waitingRef} href={waiting.href} className="set-side-waiting">
                <Icon name="waiting" size={16} />
                <span className="set-side-waiting-name">Waiting on you</span>
                {waiting.useCount ? (
                  <Broke as="piece" name="The number beside “Waiting on you”">
                    <Count useCount={waiting.useCount} loud />
                  </Broke>
                ) : (
                  waiting.count !== undefined &&
                  waiting.count > 0 && <span className="side-count side-count-loud">{waiting.count}</span>
                )}
              </Link>
              <Actions name="Waiting on you" href={waiting.href} />
            </div>
          )}
          {onShift && (
            <ShiftGroup
              {...onShift}
              isRow={isSmall}
              returnTo={() => waitingRef.current ?? groupsRef.current?.querySelector<HTMLElement>('a[data-setting-nav][tabindex="0"]')}
            />
          )}
        </div>
      </div>
      {width !== undefined && isUsual !== undefined && onWidth !== undefined && (
        <Edge width={width} isUsual={isUsual} onWidth={onWidth} />
      )}
    </nav>
  )
}
