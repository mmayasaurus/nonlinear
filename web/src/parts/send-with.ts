import { createContext, use } from 'react'
import type { SendWith } from '../keys.ts'

/** The owner's choice of which key sends comments, replies, answers and messages. `undefined`
    outside of `Shell` (such as in the gallery), where each field picks its own usual default. */
export const SendWithContext = createContext<SendWith | undefined>(undefined)

/** Which key sends here. Inside `Shell` this follows Preferences, General; outside it uses
    `fallback`. */
export const useSendWith = (fallback: SendWith = 'command'): SendWith => use(SendWithContext) ?? fallback
