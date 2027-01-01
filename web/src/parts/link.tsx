import { createContext, use, useMemo, type DOMAttributes, type ReactNode, type Ref } from 'react'
import { Link } from 'react-aria-components/Link'
import { AnyWords } from './any-words.tsx'
import './press.ts'
import './link.css'

/** What everything that leads somewhere needs from the window around it. */
export interface LinksAround {
  /** Opens a page of the internet, outside of the window. It is only ever given `http:`
      and `https:`. */
  openLink: (address: string) => void
  onGo?: ((address: string) => void) | undefined
  agent?: ((name: string) => string | undefined) | undefined
  /** What the window knows about an issue. Nothing if there is no such issue. A text asks this
      for its IDs each time that it is drawn, so it has to be a quick look at what is there. */
  issue: (id: string) => { title: string; href: string; status?: string } | undefined
}

const Around = createContext<LinksAround | undefined>(undefined)

/** Once around the whole window. React Aria's `RouterProvider` belongs there too, so that
    the pages of the window itself open without loading it anew. */
export function LinksProvider({ children, openLink, issue, agent, onGo }: LinksAround & { children: ReactNode }) {
  return <Around value={useMemo(() => ({ openLink, issue, agent, onGo }), [openLink, issue, agent, onGo])}>{children}</Around>
}

export function useLinks(): LinksAround | undefined {
  return use(Around)
}

/** Only what opens a page outside, for a part of a text. Such a part asks the window nothing
    while it is drawn: what a text shows of the window is asked once and counted. */
export function useOpenLink(): LinksAround['openLink'] | undefined {
  return use(Around)?.openLink
}

/** No host has more than 253 letters, and working one out that has takes long. */
const tooLongHost = /^\s*https?:[/\\]*[^/\\?#]{300}/i

/** An address on the internet, in the form in which it is really used, or nothing. */
export function webAddress(address: string): URL | undefined {
  if (tooLongHost.test(address) || !URL.canParse(address)) return undefined
  const url = new URL(address)
  return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined
}

/** Where an address leads: to a page of the window itself, such as `/issue/TST-14`, or
    outside. Or nowhere. `//example.com` is no page of ours, also with a tab in between: a
    browser takes that out. */
export function whereTo(address: string): { page?: string; outside?: URL } {
  if (/^(?:#|\/(?![\t\r\n]*[/\\]))/.test(address)) return { page: address }
  const outside = webAddress(address)
  return outside ? { outside } : {}
}

/** A link into this window, shared by tab gestures and the link menu. */
export function internalHref(link: HTMLAnchorElement) {
  return link.origin === window.location.origin ? link.pathname + link.search : undefined
}

/** Only the app can handle a request that isn't a page in this window. */
export function pageAddress(event: Event) {
  const address: unknown = event instanceof CustomEvent ? event.detail : undefined
  return typeof address === 'string' && address.startsWith('/') ? whereTo(address).page : undefined
}

export interface Leading {
  /** A page of the window, such as `/issue/TST-14`, or an address on the internet. That one
      opens outside: nothing can make the window itself go there. */
  href: string
}

interface LeadsProps extends Leading, Pick<DOMAttributes<Element>, 'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'> {
  label?: string | undefined
  className: string
  children: ReactNode
  /** It leads to the page that is open now: one of several tabs, or a line of the sidebar.
      VoiceOver says so, and a style finds it as `[data-current]`. */
  current?: boolean
  /** The link itself. There is none if it leads outside, or nowhere. */
  ref?: Ref<HTMLAnchorElement>
}

/** Whatever leads somewhere. If it can't lead there, only its words are left. */
export function Leads({ href, label, className, children, current = false, ref, ...tip }: LeadsProps) {
  const around = useLinks()
  const { page, outside } = whereTo(href)
  const words = <AnyWords>{children}</AnyWords>
  if (page !== undefined) {
    return (
      <Link {...tip} className={className} href={page} aria-label={label} {...(ref && { ref })} {...(current && { 'aria-current': 'page' as const })}>
        {words}
      </Link>
    )
  }
  if (!outside || !around) return <span>{words}</span>
  return (
    <Link
      {...tip}
      className={className}
      aria-label={label}
      onPress={() => {
        around.openLink(outside.href)
      }}
    >
      {words}
    </Link>
  )
}

interface TextLinkProps extends Leading {
  children: ReactNode
  /** `underlined`, in the color of the text around it: an issue, a file. `words`, in the
      accent color: a way on, such as "Look at AI accounts". */
  look?: 'underlined' | 'words'
}

/** A link in a text, or on its own. Our own words, so it doesn't say where it leads. For a
    text that somebody wrote there is `Markdown`. */
export function TextLink({ href, children, look = 'underlined' }: TextLinkProps) {
  return (
    <Leads href={href} className={look === 'words' ? 'link link-words' : 'link'}>
      {children}
    </Leads>
  )
}
