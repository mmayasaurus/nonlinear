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

/** A number in the address mustn't make the gallery fill all the memory it can. */
export function howMany(asked: string | null): number {
  const count = Number(asked)
  return Number.isInteger(count) && count > 0 ? Math.min(count, 20_000) : 0
}
