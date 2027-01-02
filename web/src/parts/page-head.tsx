import { use, type ReactElement, type ReactNode } from 'react'
import { Around } from '../screens/shell/around.ts'
import { Icon } from '../icons/icon.tsx'
import { Actions } from './actions/actions.tsx'
import { AnyWords } from './any-words.tsx'
import { HeadButtons } from './button.tsx'
import { MenuItem, SubMenu } from './actions/offer.tsx'
import { PaneClose, usePaneSize } from './panes/active.ts'
import { GuideButton } from './guide-button.tsx'
import { Leads } from './link.tsx'
import { Words } from './long-words.tsx'
import { WhileHere } from './while-here.tsx'
import './page-head.css'

/** One of the pages of a screen. */
export interface PageTab<K extends string = string> {
  id: K
  name: string
  /** Where it is, such as `/usage/work`. */
  href: string
}

interface PageHeadProps<K extends string> {
  /** The name of the screen, such as "Usage and stats". More than words, such as a project's
      name with its menu, is given as it is to be shown. */
  standalone?: boolean
  actions?: boolean
  menu?: ReactNode
  title: string | ReactElement
  /** The page that this one stands behind, by its name and where it is. It stands before the
      title, as the way back: "Crew ›". */
  behind?: { name: string; href: string }
  /** The pages of the screen, if it has several. */
  tabs?: readonly PageTab<K>[]
  /** The `id` of the page that this is. */
  page?: K
  /** What the tabs are, for VoiceOver, if the title isn't words: "Pages of this project". */
  label?: string
  /** At the right: a button, who works here, whether everything is saved. */
  children?: ReactNode
}

/** The head of a screen: its name, its pages as tabs, and what stands at the right. The tab of
    the page that is open says so, to VoiceOver too. */
export function PageHead<K extends string>({ title, behind, tabs = [], page, label, children, standalone, actions, menu: lines }: PageHeadProps<K>) {
  const { favorite, pageActions } = standalone ? {} : use(Around) ?? {}
  const close = !standalone && use(PaneClose)
  const pageName = pageActions?.name ?? (typeof title === 'string' ? title : label)
  const pane = usePaneSize()
  const compact = pane && pane.width < 600 && pageActions && actions === undefined
  const pagesInMenu = compact && tabs.length > 3
  const items = pagesInMenu || (compact && behind) ? <>
    {lines}
    {behind && <MenuItem href={behind.href}>{behind.name}</MenuItem>}
    {pagesInMenu && <SubMenu label={label ?? 'Pages'}>
      {tabs.map(({ id, name, href }) => <MenuItem key={id} href={href}>{name}</MenuItem>)}
    </SubMenu>}
  </> : lines
  const menu = actions === undefined && pageName && (lines || pageActions) && (
    <Actions name={pageName} excludeFromTabOrder={false} href={pageActions?.href} page>{items}</Actions>
  )
  return (
    <header className="page-head" data-actions={actions || !!menu || undefined}>
      {!compact && behind && (
        <nav className="page-behind" aria-label="Previous page">
          <Leads href={behind.href} className="page-behind-link">
            <Words>{behind.name}</Words>
          </Leads>
          <Icon name="chevron" size={13} />
        </nav>
      )}
      <h1>{typeof title === 'string' ? <Words>{title}</Words> : title}</h1>
      {!pagesInMenu && tabs.length > 0 && (
        <nav aria-label={label ?? (typeof title === 'string' ? `Pages of ${title}` : 'Pages')}>
          {tabs.map(({ id, name, href }) => (
            <WhileHere key={id} returnTo={(nav) => nav.querySelector<HTMLElement>('[aria-current=page]')}>
              <Leads href={href} className="page-tab" current={id === page}>
                <span>
                  <Words>{name}</Words>
                </span>
              </Leads>
            </WhileHere>
          ))}
        </nav>
      )}
      {(children !== undefined || favorite || menu || close) && (
        <div className="page-head-right">
          <HeadButtons value><AnyWords inRow>{children}</AnyWords></HeadButtons>
          {favorite}
          {menu}
          {close && <GuideButton />}
          {close}
        </div>
      )}
      {!close && <GuideButton />}
    </header>
  )
}
