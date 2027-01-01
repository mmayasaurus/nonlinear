import { createContext, type ComponentType } from 'react'

/** The name of a code block that is a live list of issues. */
export const ISSUES = 'issues'
export const DIAGRAM = 'mermaid'

export interface IssuesBlockProps {
  /** The lines in the block, which say what it lists. */
  text: string
  /** Without it the list can only be read. */
  onText?: ((text: string) => void) | undefined
}

/** What draws the blocks that show something of the window. Without it they are code, as they are in
    the text. */
export const BlocksAround = createContext<{ issues: ComponentType<IssuesBlockProps> } | undefined>(undefined)
