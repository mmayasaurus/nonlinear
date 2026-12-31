import { createContext, use, useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { IconsProvider } from '../../icons/ink.tsx'
import { toast } from '../../parts/toast.tsx'
import { useStanding, useStore } from '../../store/hooks.tsx'
import { useChosenLook } from '../../theme/chosen-look.ts'
import { useOwnFonts } from '../../theme/own-fonts.ts'
import type { Looks } from '../../wire/Looks.ts'
import { useLook } from '../find/look.ts'
import type { WholeLook } from '../yours/made-of.ts'
import { usualWhole, useWholeLook } from './wear.ts'

// The look of the whole window, around everything in it.

const TryOn = createContext<(look: WholeLook | null) => void>(() => undefined)

/** Has the window wear a look that isn't saved yet, while somebody still picks it. `null`: what is
    saved. */
export const useTryOn = () => use(TryOn)

const none: Looks = { saved: [], fonts: [] }

/** Wears what the owner chose. Every window hears of a change by itself, also one behind another. */
export function ChosenLook({ children }: { children: ReactNode }) {
  const store = useStore()
  const { look: saved } = useChosenLook()
  const [tried, setTried] = useState<WholeLook | null>(null)
  const look = tried ?? saved
  const used = Object.values(look.fonts).flatMap((font) => ('own' in font ? [font.own] : []))
  // Most looks have none, and then nobody has to ask.
  const { fonts } = useLook(used.length > 0 ? { window: 'looks' } : undefined, { parts: ['looks'] })?.answer ?? none
  const its = fonts.filter(({ id }) => used.includes(id))
  const broken = useOwnFonts(its, store.fetchFile, useStanding().is === 'here')
  const names = its.filter(({ id }) => broken.includes(id)).map(({ name }) => name).join(', ')
  useEffect(() => {
    if (names === '') return
    toast({ text: `${names} can’t be shown`, note: 'Nonlinear is using the default font. Choose another font in Appearance.', wrong: true })
  }, [names])
  const icons = useWholeLook(look, fonts.filter(({ id }) => !broken.includes(id)))
  useLayoutEffect(() => {
    const { dataset } = document.documentElement
    if (look.rows === usualWhole.rows) delete dataset['rows']
    else dataset['rows'] = look.rows
  }, [look.rows])
  const tryOn = useCallback((to: WholeLook | null) => { setTried(to) }, [])
  return (
    <TryOn value={tryOn}>
      <IconsProvider set={icons}>{children}</IconsProvider>
    </TryOn>
  )
}
