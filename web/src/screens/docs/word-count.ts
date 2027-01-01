import { createContext } from 'react'
import { usePref } from '../../store/hooks.tsx'

export const WORD_COUNT = 'Word count while editing'
export const useWordCount = () => usePref<boolean>('docs.word_count', true)

export const WordCountChoice = createContext<ReturnType<typeof useWordCount> | undefined>(undefined)
