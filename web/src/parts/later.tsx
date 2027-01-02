import { use, useState } from 'react'
import { AutocompleteStateContext } from 'react-aria-components/Autocomplete'
import { MenuItem } from './menu.tsx'
import { number } from './number.ts'

/** So many more with each press. */
export const STEP = 100

/** A choice that may wait: all of them are here, but drawing thousands takes seconds. */
export interface MayWait {
  name: string
  /** What searching finds it by, if its name isn't enough. */
  text?: string | undefined
  /** It isn't drawn until somebody asks for more, searches for it or has chosen it. */
  later?: boolean | undefined
}

export const finds = ({ name, text = name }: MayWait, typed: string) => text.toLowerCase().includes(typed.toLowerCase())

/** What to draw of the choices, how many more there are, and how many to `ask` for next. Of those that
    wait, a search shows the first ones that it finds. */
export function soFar<C extends MayWait>(choices: readonly C[], typed: string, asked: number, isChosen: (choice: C) => boolean) {
  const most = typed === '' ? asked : Math.max(asked, STEP)
  let waiting = 0
  const shown = choices.filter((choice) => {
    if (!choice.later || isChosen(choice)) return true
    if (!finds(choice, typed)) return false
    waiting++
    return waiting <= most
  })
  const left = Math.max(0, waiting - most)
  return { shown, left, ask: most + STEP }
}

export const showMore = (left: number) => `Show ${number(Math.min(STEP, left))} more`

/** The same for the lines of a menu, with the line that shows more of them. That one stands outside of
    the section, or it would be one of the choices. */
export function useSoFar<C extends MayWait & { id: string }>(choices: readonly C[], chosen: readonly string[]) {
  const typed = use(AutocompleteStateContext)?.inputValue ?? ''
  const [asked, setAsked] = useState(0)
  const { shown, left, ask } = soFar(choices, typed, asked, ({ id }) => chosen.includes(id))
  return {
    shown,
    // The search goes through the lines by their text, and this one has to stay.
    more: left > 0 && <MenuItem id="show more" text={typed || showMore(left)} shouldCloseOnSelect={false} onAction={() => { setAsked(ask) }}>{showMore(left)}</MenuItem>,
  }
}
