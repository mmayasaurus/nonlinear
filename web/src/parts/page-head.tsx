import type { ReactElement, ReactNode } from 'react'
import { AnyWords } from './any-words.tsx'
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
  title: string | ReactElement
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
export function PageHead<K extends string>({ title, tabs = [], page, label, children }: PageHeadProps<K>) {
  return (
    <header className="page-head">
      <h1>{typeof title === 'string' ? <Words>{title}</Words> : title}</h1>
      {tabs.length > 0 && (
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
      {children !== undefined && (
        <div className="page-head-right">
          <AnyWords inRow>{children}</AnyWords>
        </div>
      )}
      <GuideButton />
    </header>
  )
}
