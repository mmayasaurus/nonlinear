import { activeMain } from '../../parts/panes/active.ts'
import { activeRow } from '../../parts/actions/keys.ts'
import { selectedNow, type Selected } from './selected.ts'

/** What the command menu is about when it opens: the issues that are selected, the one that
    somebody is at, or nothing. `inList`: that one is a line of the screen, and not its page. */
export type About = { selected: Selected } | { issue: string; inList?: boolean; href?: string | undefined } | undefined

/** The issue whose page this is, by its address. */
export const issueAt = (path: string) => /^\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)(?:\/|$)/.exec(path)?.[1]

/** `path`: the address of the screen. */
export function aboutNow(path: string): About {
  const selected = selectedNow()
  if (selected) return { selected }
  const line = activeRow(document.activeElement)?.closest<HTMLElement>('[data-issue]')
  const issue = line?.dataset['issue'] ?? issueAt(path)
  return issue === undefined ? undefined : { issue, inList: !!line, href: line?.dataset['tabHref'] }
}

/** What a menu or a question about these issues hangs on: the first of their lines that is on
    the page, or else the title of the screen. It stays the same as long as it is there. */
export function anchorFor(ids: readonly string[]) {
  let last: Element | null = null
  const isIt = (one: Element | null) => one?.isConnected === true && activeMain()?.contains(one) && (!(one instanceof HTMLElement) || one.dataset['issue'] === undefined || ids.includes(one.dataset['issue']))
  return {
    /** Gives the focus to one of the lines, if what had it before is another element by then, as
        the card of an issue that went to another column. A list of React Aria doesn't take the
        focus back to a line that it is told, so this gives it. Nothing if none is on the page. */
    line: (): HTMLElement | null => {
      const main = activeMain()
      const its = ids.map((id) => main?.querySelector<HTMLElement>(`[data-issue="${CSS.escape(id)}"]`)).find((one) => one !== null) ?? null
      its?.focus()
      return its
    },
    get current(): Element | null {
      if (isIt(last)) return last
      const main = activeMain()
      const lines = ids.flatMap((id) => [...(main?.querySelectorAll(`[data-issue="${CSS.escape(id)}"]`) ?? [])])
      const isInSight = (one: Element) => {
        const { top, bottom } = one.getBoundingClientRect()
        return bottom > 0 && top < window.innerHeight
      }
      last = lines.find(isInSight) ?? main?.querySelector('h1') ?? null
      return last
    },
  }
}
