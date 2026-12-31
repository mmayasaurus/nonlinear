import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useFocusBack, useGoesAway } from '../../parts/hanging.ts'

/** A note by its number, or the one that somebody is writing. */
type Which = number | 'new'

/** Knows which boxes are on the page, and which one takes the focus when it comes there. */
export class Boxes {
  readonly #shown = new Set<Which>()
  #wants: { of: Which; isField: boolean; caret: number | null } | null = null

  has(of: Which) {
    return this.#shown.has(of)
  }

  /** Somebody has just opened it. */
  opens(of: Which) {
    this.#wants = { of, isField: of === 'new', caret: null }
  }

  /** Gives back what to call when it goes. It can come again at once, at another line. */
  comes(of: Which, box: HTMLElement) {
    this.#shown.add(of)
    if (this.#wants?.of === of) {
      const { isField, caret } = this.#wants
      this.#wants = null
      const field = isField ? box.querySelector('textarea') : null
      ;(field ?? box.querySelector<HTMLElement>('[role=dialog]'))?.focus({ preventScroll: true })
      if (caret !== null) field?.setSelectionRange(caret, caret)
    }
    return () => {
      this.#shown.delete(of)
      const has = document.activeElement
      if (!box.contains(has)) return
      const field = has instanceof HTMLTextAreaElement ? has : null
      this.#wants = { of, isField: field !== null, caret: field?.selectionStart ?? null }
    }
  }
}

/** A note or its thread below its lines, as `Beside` is on a canvas. Lines come and go while agents work,
    and then it is drawn anew at another line. Whoever writes in it goes along. */
export function NoteBox({ of, boxes, children }: { of: Which; boxes: Boxes; children: ReactNode }) {
  const code = useRef<Element>(null)
  const back = useFocusBack(true, () => code.current?.querySelector<HTMLElement>('.code-reading') ?? code.current?.querySelector<HTMLElement>('.code-cards'))
  const own = useGoesAway<HTMLDivElement>(() => back({ defaultTarget: null }))
  useLayoutEffect(() => {
    const box = own.current
    if (!box) return
    code.current = box.closest('.code')
    return boxes.comes(of, box)
  }, [of, boxes, own])
  return <div className="code-note" ref={own}>{children}</div>
}
