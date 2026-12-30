import { Found } from './found.tsx'
import './title.css'

interface TitleProps {
  /** The whole title. */
  children: string
  /** How many lines of it show at most: two in a row or a line of a list, three on a card, six on
      a narrow card that shows little else. */
  lines?: 1 | 2 | 3 | 6
  /** What was searched for, to mark it. */
  found?: string
}

/** WebKit says the same height for all of it and for what shows. So this asks without the limit,
    and nothing of that is ever drawn. */
function isCut(one: HTMLElement): boolean {
  // A line that doesn't break is wider than what shows of it.
  if (one.scrollWidth > one.clientWidth) return true
  const { clientHeight } = one
  one.style.webkitLineClamp = 'none'
  const isMore = one.clientHeight > clientHeight
  one.style.webkitLineClamp = ''
  return isMore
}

/** A title that somebody else wrote, in a row, a line of a list or a card. A long one ends
    with "…" after a few lines, so that every line of a list stays about as high as the others.
    Whoever points at it reads all of it in a small label. VoiceOver reads all of it anyway:
    nothing is taken out of the page. */
export function Title({ children, lines = 2, found = '' }: TitleProps) {
  return (
    <span
      className="title"
      data-lines={lines}
      onPointerEnter={({ currentTarget: one }) => {
        if (isCut(one)) one.title = children
        else one.removeAttribute('title')
      }}
    >
      <Found words={found}>{children}</Found>
    </span>
  )
}
