import { createContext, use, useCallback, useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import type { Does, Where } from '../../keys.ts'
import { placeOf } from './places.ts'

// What a screen can ask of the window around it, beyond what it is given as props.

/** What a screen says about the keys while it is shown. */
export interface ScreenKeys {
  /** Where the keyboard is now, see `Where` in keys.ts. It is asked at each key. */
  where: () => Exclude<Where, 'dialog'>
  /** Does what a key stands for, and says whether it did. If not, the key goes on. */
  act: (does: Does) => boolean
}

export interface FavoriteAction {
  show?: boolean
  unpin?: (then: (event?: number) => void) => void
  isOn: boolean
  toggle: () => void
  off: string | undefined
}

export interface AroundAScreen {
  favorite?: ReactNode
  pane?: number
  pageActions?: { name: string; href: string } | undefined
  /** The same action as the pin, for a page that isn't open. */
  favoriteFor?: (href: string) => FavoriteAction
  favoriteFolders?: {
    pinned: string
    folders: readonly { id: number; name: string }[]
    putIn: (href: string, into: number | null) => void
  } | undefined
  /** Only the screen in front offers the guide, in its head or in its dialog. */
  guide?: { isOpen: boolean; toggle: () => void; open?: (id: string) => void; dialog?: boolean } | undefined
  /** The name of the entry of the history that is shown. */
  entry: string
  choices?: string
  /** The same entry got another name, as when somebody chose a view. */
  instead: boolean
  /** Takes the keys for a screen, and gives back what lets go of them. */
  takeKeys: (keys: ScreenKeys) => () => void
  /** Whether a line of the list of screens has its screen: by its address, such as `/new`. `page`:
      and this page of it. */
  isBuilt: (address: string, page?: string) => boolean
  /** The prefix of the team that the sidebar shows. Nothing if there is none. */
  team: string | undefined
}

export const Around = createContext<AroundAScreen | undefined>(undefined)

function useAround(): AroundAScreen {
  const around = use(Around)
  if (!around) throw new Error('This needs the window around it: only a screen in the list of screens can use it.')
  return around
}

/** Says whether another screen is there yet, by its address in ../all.ts. A link to one that isn't
    built would lead nowhere, so a screen shows no such link. It shows by itself once that line has
    its screen. A screen can be there before all of its pages are: name the page too.

    ```tsx
    const isBuilt = useIsBuilt()
    const history = isBuilt('/issue/:issue/history') ? addressOf('/issue/:issue/history', { issue }) : null
    ``` */
export function useIsBuilt(): AroundAScreen['isBuilt'] {
  return useAround().isBuilt
}

/** The prefix of the team that the window shows, for a screen that makes something new in it and
    has no team in its address, such as "Add a project". */
export function useTeamShown(): string | undefined {
  return useAround().team
}

/** Something that a screen keeps for as long as its entry of the history is there: which
    group is folded, which line is marked. Whoever goes away and comes back finds it as it was.
    How far a list was scrolled, and what had the focus, the window keeps by itself: give the
    list a `data-place`.

    ```tsx
    const [folded, setFolded] = useKept<string[]>('folded', [])
    ``` */
export function useKept<T>(name: string, fallback: T): [T, (to: T) => void] {
  const { entry, instead } = useAround()
  const read = () => {
    const { own } = placeOf(entry)
    return { entry, name, value: own.has(name) ? (own.get(name) as T) : fallback }
  }
  const [kept, setKept] = useState(read)
  // Two entries can show the same screen. On a replacement the window moves what was
  // kept only after this draw, so the value is still under the old name.
  if (kept.entry !== entry || kept.name !== name) {
    setKept(instead && kept.name === name ? { ...kept, entry } : read())
  }
  const set = useCallback(
    (to: T) => {
      placeOf(entry).own.set(name, to)
      setKept({ entry, name, value: to })
    },
    [entry, name],
  )
  return [kept.value, set]
}

/** Tells the window which keys of the list of shortcuts this screen takes, and where the
    keyboard is in it. Without it only the keys that lead somewhere count.

    ```tsx
    useScreenKeys(() => (marked ? 'list' : 'page'), (does) => does === 'open' && open(marked))
    ``` */
export function useScreenKeys(where: ScreenKeys['where'], act: ScreenKeys['act']) {
  const { takeKeys } = useAround()
  const whereNow = useEffectEvent(where)
  const actNow = useEffectEvent(act)
  useEffect(() => takeKeys({ where: () => whereNow(), act: (does) => actNow(does) }), [takeKeys])
}
