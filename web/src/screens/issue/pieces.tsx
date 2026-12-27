import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { InputContext } from 'react-aria-components/Input'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { called } from './happened.ts'
import type { CrewNow } from './props.ts'

/** The name of a part of the page, how far it is, and what can be added to it. */
export function Part({ name, count, add, children }: { name: string; count?: ReactNode; add?: ReactNode; children: ReactNode }) {
  return (
    <section className="issue-part" aria-label={name}>
      <header className="issue-part-head">
        <h2>{name}</h2>
        {count && <span className="issue-count">{count}</span>}
        <span className="issue-part-add">{add}</span>
      </header>
      {children}
    </section>
  )
}

/** The crew by name, and the owner's own name. */
export interface People {
  crew: readonly CrewNow[]
  owner: string
}

/** Whoever did something, by the name that the server gives. The words stand beside it. */
export function Face({ of, people, size = 22 }: { of: string; people: People; size?: number }) {
  if (of === 'system') return <OurPortrait size={size} silent />
  if (of === 'owner') return <Portrait name={people.owner} owner size={size} silent />
  const face = people.crew.find(({ name }) => name === of)?.portrait
  return <Portrait name={called(of)} face={face} size={size} silent />
}

/** Opens the Mac's window to choose files. Its hidden input is one of React Aria's. Inside a
    `Field` it would take the field's text for its own value, and WebKit throws then. So it is
    told that there is no field around it. */
export function Attach({ children = 'Attach', several = true, onAttach }: { children?: string; several?: boolean; onAttach: (files: File[]) => void }) {
  return (
    <InputContext value={null}>
      <FileTrigger
        allowsMultiple={several}
        onSelect={(files) => {
          if (files?.length) onAttach([...files])
        }}
      >
        <Button look="quiet" size="small" icon="clip">
          {children}
        </Button>
      </FileTrigger>
    </InputContext>
  )
}

/** For what can go away while somebody writes in it: a question that an agent passes an answer
    on to, or a check that is over. The page gets the focus then, and the rest of the word
    doesn't become a key of something else. */
export function useGoesAway<E extends HTMLElement>() {
  const box = useRef<E>(null)
  useLayoutEffect(() => {
    const it = box.current
    return () => {
      if (!it?.contains(document.activeElement)) return
      restKeys()
      it.closest('main')?.focus()
    }
  }, [])
  return box
}

/** Somebody's words inside a sentence of ours. A list or a title would look odd in quotes. */
export function quotedText(text: string): string {
  return /[\r\n]|^\s*(?:[-*+>#|]|\d+[.)])\s/.test(text) ? text : `“${text}”`
}
