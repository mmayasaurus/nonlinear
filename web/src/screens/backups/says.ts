import { toast } from '../../parts/toast.tsx'
import { words } from '../../store/words.ts'

export const wordsOf = (why: unknown) => (why instanceof Error ? why.message : String(why))

/** Says that something didn't work. If the answer got lost on its way, nobody knows that: then only
    `unsure` is true. */
export const failed = (text: string, unsure = 'Nonlinear hasn’t confirmed the result yet.') => (why: unknown) => {
  const note = wordsOf(why)
  toast({ text: note === words.unsureOnce ? unsure : text, note, wrong: true })
}
