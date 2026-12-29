import { useLayoutEffect } from 'react'
import { usePref } from '../store/hooks.tsx'
import { isMode, isRowHeight, lookPrefs, rowsPref, usualLook, usualRows, useLook } from './look.ts'

/** What the owner chose for the whole window. */
export function useChosenLook() {
  const [theme] = usePref<string>(lookPrefs.theme, usualLook.theme)
  const [mode] = usePref<string>(lookPrefs.mode, usualLook.mode)
  const [font] = usePref<string>(lookPrefs.font, usualLook.font)
  useLook({ theme, mode: isMode(mode) ? mode : usualLook.mode, font })
  const [rows] = usePref(rowsPref, usualRows, isRowHeight)
  useLayoutEffect(() => {
    if (rows === usualRows) delete document.documentElement.dataset['rows']
    else document.documentElement.dataset['rows'] = rows
  }, [rows])
}
