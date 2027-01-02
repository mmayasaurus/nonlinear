import { createContext, use, type ReactNode } from 'react'
import type { Room } from './layout.ts'

/** Only the screen with the frame may register shortcuts and commands for the window.
    A screen on its own (including in the gallery) always has them. */
export const PaneActive = createContext(true)
export const usePaneActive = () => use(PaneActive)

/** The window makes room in its tab strip for the saved Chats layout. */
export const ChatStrip = createContext<HTMLElement | null | undefined>(undefined)

/** The close button shares the head with the guide, including when the head wraps. */
export const PaneClose = createContext<ReactNode>(null)

export const PaneSize = createContext<Room | undefined>(undefined)
export const usePaneSize = () => use(PaneSize)

/** A gallery or standalone screen has just the one main. */
export const activeMain = () => document.querySelector<HTMLElement>('main#content') ?? document.querySelector('main')

/** Include the Plan panel beside the page. Standalone examples have no frame. */
export const activeScreen = (): ParentNode => document.querySelector('.window-pane[data-active]') ?? document
