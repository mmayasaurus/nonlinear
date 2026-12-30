import type { Colors } from './palettes.ts'

// Colors that somebody could have picked, for the gallery. They stand here because all colors do.

interface Both { light: Partial<Colors>; dark: Partial<Colors> }

export const rainyColors: Both = {
  light: { acc: '#744bbb', panel: '#faf8ff', side: '#e9dcfb', ink: '#2a1b4a', prog: '#7e5a06', rev: '#2560b8', check: '#8c45a0', done: '#04703f', stuck: '#b92a27', mut: '#5d5176' },
  dark: { acc: '#ac95ef', panel: '#1f1a35', side: '#171229', ink: '#f2eeff', prog: '#c08f1f', rev: '#6595cf', check: '#bd7bbf', done: '#47a46d', stuck: '#e7746c' },
}
/** Three of them can't be read. */
export const faintColors: Both = { light: { ...rainyColors.light, acc: '#b79bea', prog: '#d9b04a', done: '#6cc79a' }, dark: {} }
