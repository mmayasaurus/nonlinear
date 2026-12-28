// How well two colors can be told apart, from 1 to 21, as WCAG 2.2 works it out:
// https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio

/** How much light each step of red, green or blue gives. Worked out once, because "Fix it for
    me" asks for thousands of colors. */
const light = Array.from({ length: 256 }, (_, part) => {
  const c = part / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = partsOf(hex).map((part) => light[part] ?? 0)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Red, green and blue, each from 0 to 255. */
export function partsOf(hex: string): number[] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`"${hex}" isn't a color such as #2e4a86.`)
  const all = parseInt(hex.slice(1), 16)
  return [all >> 16, (all >> 8) & 255, all & 255]
}

/** The other way round. What lies between two steps goes to the nearer one. */
export function hexOf(parts: readonly number[]): string {
  return `#${parts.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`
}

export function contrast(one: string, other: string): number {
  const [a, b] = [luminance(one), luminance(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** `share` of one color over another, as `color-mix(in srgb, …)` does it. */
export function mixed(one: string, other: string, share: number): string {
  const under = partsOf(other)
  return hexOf(partsOf(one).map((part, i) => part * share + (under[i] ?? 0) * (1 - share)))
}
