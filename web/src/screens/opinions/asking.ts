import { createContext, use } from 'react'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import type { OpinionSource } from '../../wire/OpinionSource.ts'

export type About = { id: string; again?: OpinionRound } | {
  idea: string
  project?: number | null | undefined
  source?: OpinionSource
}

export const Asking = createContext<((about: About) => void) | null>(null)
export const useAskOpinions = () => use(Asking)
