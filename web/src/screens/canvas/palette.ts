/* eslint-disable no-restricted-syntax -- these are colors of somebody's own designs, and none of the window */
import type { ProjectLook } from '../../wire/ProjectLook.ts'

/** What a look begins with. Nothing of it counts before it is saved. */
export const beginning: ProjectLook = {
  colors: [
    { name: 'accent', light: '#2c4a86', dark: '#8fb0ff' },
    { name: 'text', light: '#1f2328', dark: '#eef0f3' },
    { name: 'background', light: '#ffffff', dark: '#16181c' },
    { name: 'card', light: '#f4f6f7', dark: '#22252b' },
  ],
  fonts: [{ name: 'text', value: '-apple-system, sans-serif' }],
  sizes: [{ name: 'text', value: '16px' }, { name: 'title', value: '28px' }],
  corners: [{ name: 'card', value: '12px' }],
}
/** For a part of a screen, while its project has no look. */
export const usual = ['#1f2328', '#ffffff', '#2c4a86', '#267a4b', '#a86a00', '#b3332f']
/** How a color is written, in an empty field. */
export const [EXAMPLE, EXAMPLE_DARK] = ['#2c4a86', '#8fb0ff']
