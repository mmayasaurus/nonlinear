import { usualLook, type Look } from '../theme/look.ts'

/** `gallery.html?theme=indigo&mode=dark&font=lexend` */
export function asked(): Look {
  const from = new URLSearchParams(window.location.search)
  const mode = from.get('mode')
  return {
    theme: from.get('theme') ?? usualLook.theme,
    mode: mode === 'light' || mode === 'dark' ? mode : 'mac',
    font: from.get('font') ?? usualLook.font,
  }
}
