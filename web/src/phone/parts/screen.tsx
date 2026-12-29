import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Toasts } from '../../parts/toast.tsx'
import type { Around, TabName } from '../around.ts'
import { Band } from '../screens/between/band.tsx'

interface ScreenProps {
  /** What is in it, for VoiceOver, where it scrolls. */
  label: string
  head?: ReactNode
  /** What there is to press, at the bottom, where the thumb is. */
  low?: ReactNode
  /** No line above it: nothing goes on behind it. */
  isLowPlain?: boolean
  /** Lines from edge to edge. */
  isWide?: boolean
  /** Behind `low`, such as the bar that says that the Mac is away. */
  end?: ReactNode
  children: ReactNode
}

/** One screen: what stands at the top, what can be scrolled, and what there is to press. With
    very big letters there is no room for that. Then all of it scrolls. */
export function Screen({ label, head, low, isLowPlain = false, isWide = false, end, children }: ScreenProps) {
  // With very big letters the page itself scrolls. Then the Tab key has to reach it.
  const [scrolls, setScrolls] = useState(false)
  // If all of it becomes another page while somebody is in it, that one has the focus.
  const box = useGoesAway<HTMLElement>()
  useEffect(() => {
    const page = box.current
    if (!page) return
    const sizes = new ResizeObserver(() => { setScrolls(getComputedStyle(page).overflowY === 'auto' && page.scrollHeight > page.clientHeight) })
    for (const one of [page, ...page.children]) sizes.observe(one)
    return () => { sizes.disconnect() }
  }, [box])
  return (
    <main ref={box} className="phone-screen" tabIndex={scrolls ? 0 : -1}>
      {head}
      <Scroller label={label} className={isWide ? 'screen-goes-on screen-wide' : 'screen-goes-on'}>{children}</Scroller>
      <div className="toasts-of-phone"><Toasts /></div>
      {low !== undefined && <div className={isLowPlain ? 'low low-plain' : 'low'}>{low}</div>}
      {end}
    </main>
  )
}

/** One of the four places: its name, the bar if something is between phone and Mac, the tabs. */
export function Place({ name, tab, around, extra, ...rest }: Omit<ScreenProps, 'label' | 'head' | 'end'> & {
  name: string
  tab: TabName
  around: Around
  /** Beside the face, such as "Filter". */
  extra?: ReactNode
}) {
  return (
    <>
      <Screen
        {...rest}
        label={name}
        head={
          <header className="place-head">
            <h1>{name}</h1>
            {extra}
            <Leads href={around.to.settings} label="Settings of this phone" className="round place-me">
              <Portrait name={around.owner} owner size={34} silent />
            </Leads>
          </header>
        }
        end={<Band mac={around.mac} waits={around.waits} />}
      />
      <Tabs on={tab} around={around} />
    </>
  )
}

/** The way back, and what belongs to this page at the right. */
export function Back({ to, children, right }: { to: string; children: string; right?: ReactNode }) {
  return (
    <header className="back">
      <Leads href={to} className="back-to">
        <Icon name="chevron" size={24} />
        <Words>{children}</Words>
      </Leads>
      <span className="back-right">{right}</span>
    </header>
  )
}

/** The four places. The number is the one that the app's icon has too. */
function Tabs({ on, around: { to, count, hasNews } }: { on: TabName; around: Around }) {
  const tab = (id: TabName, icon: IconName, name: string, href: string, mark?: ReactNode) => (
    <li>
      <Leads href={href} className="tab" current={id === on}>
        <Icon name={icon} size={25} />
        <span>{name}</span>
        {mark}
      </Leads>
    </li>
  )
  return (
    <nav className="tabs" aria-label="Main">
      <ul>
        {tab('waiting', 'waiting', 'Waiting', to.waiting, count > 0 && <span className="tab-count">{count > 99 ? '99+' : count}</span>)}
        {tab('inbox', 'inbox', 'Inbox', to.inbox, hasNews && <span className="tab-dot" role="img" aria-label="Something new" />)}
        {tab('issues', 'mine', 'Issues', to.issues)}
        {tab('crew', 'crew', 'Crew', to.crew)}
      </ul>
    </nav>
  )
}

/** Lines that lead somewhere. One of them can go by itself: an agent took the issue, or the Mac
    has the answer. Then the next one has the focus. Each says which it is with `data-key`. */
export function Rows({ children }: { children: ReactNode }) {
  return <ul ref={useNextLine()} className="rows">{children}</ul>
}

interface GroupsProps {
  className: string
  /** `id`: two groups can have the same name, such as a status of two teams. A key is that of the
      thing itself, wherever it stands. */
  groups: readonly { id: string; name: string; rows: readonly { key: string | number; row: ReactNode }[] }[]
}

/** Things of several kinds, each kind below its name and how many there are. All of it is one flat
    list. So a line that goes to another group stays the same one, and keeps the focus. */
export function Groups({ className, groups }: GroupsProps) {
  return (
    <ul ref={useNextLine()} className={className}>
      {groups.flatMap(({ id, name, rows }) => [
        <li key={`group ${id}`} className="group-name"><h2><Words>{name}</Words> <span>{rows.length}</span></h2></li>,
        ...rows.map(({ key, row }) => <li key={key} data-key={key}>{row}</li>),
      ])}
    </ul>
  )
}

/** A quieter sentence. */
export function Small({ children }: { children: ReactNode }) {
  return <p className="small">{children}</p>
}
