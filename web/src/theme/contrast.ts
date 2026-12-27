// How well two colors can be told apart, from 1 to 21, as WCAG 2.2 works it out:
// https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = parts(hex).map((part) => {
    const c = part / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function parts(hex: string): number[] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`"${hex}" isn't a color such as #2e4a86.`)
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
}

export function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

/** `share` of one color over another, as `color-mix(in srgb, …)` does it. */
export function mixed(one: string, other: string, share: number): string {
  const under = parts(other)
  return `#${parts(one)
    .map((part, i) => Math.round(part * share + (under[i] ?? 0) * (1 - share)))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('')}`
}
