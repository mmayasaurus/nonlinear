import { activeScreen } from '../../parts/panes/active.ts'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { InputContext } from 'react-aria-components/Input'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { AgentPortrait } from '../../parts/agent-portrait.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { called } from './happened.ts'
import type { CrewNow, Place, Writing } from './props.ts'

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
export function Face({ of, people, size = 22, plain = false }: { of: string; people: People; size?: number; plain?: boolean }) {
  if (of === 'system') return <OurPortrait size={size} silent />
  if (of === 'owner') return <Portrait name={people.owner} owner size={size} silent />
  const face = people.crew.find(({ name }) => name === of)?.portrait
  return <AgentPortrait name={called(of)} face={face} size={size} plain={plain} />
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

/** Around a button that takes itself away, such as "Take it off" at a flag. The focus goes
    where `returnTo` says, or to the page, and never nowhere. `isOwn` says whether whoever
    sits here asked for it: then the keys go on at once. */
export function Goes({ returnTo, isOwn, children }: { returnTo?: ReturnTo; isOwn?: () => boolean; children: ReactNode }) {
  const box = useGoesAway<HTMLSpanElement>(returnTo, isOwn)
  return (
    <span ref={box} className="issue-goes">
      {children}
    </span>
  )
}

/** For a line that its own menu takes away. If the line is gone before the menu has closed,
    the focus goes to the line after it, or to the one before: `note` at the press, with
    something of the line, and `returnTo` for the menu. If the line goes later, the list sees
    to it (`useNextLine`). */
export function useNeighbor() {
  const near = useRef<HTMLElement | null>(null)
  return {
    note: (from: Element | null | undefined) => {
      const line = from?.closest('[data-key]')
      const beside = [line?.nextElementSibling, line?.previousElementSibling].find((one) => one instanceof HTMLElement && one.matches('[data-key]'))
      near.current = beside instanceof HTMLElement ? beside : null
    },
    returnTo: () => {
      const to = near.current
      if (!to?.isConnected) return null
      // A line isn't something to press. It only has the focus until the next key.
      if (to.tabIndex < 0 && !to.hasAttribute('tabindex')) to.tabIndex = -1
      return to
    },
  }
}

/** Whose doing it is when something goes away. `did` at the press that asks for it: `what` goes,
    and `place` says how far that is. `isMine` when it goes. After a no from the server it isn't
    ours any more: if an agent does the same later, that is the agent's doing. */
export function useOwnDoing({ saving }: Pick<Writing, 'saving'>) {
  const asked = useRef<{ place: Place; what: string; isSpokenOf: boolean } | null>(null)
  // After what goes has gone, which asks `isMine` before this.
  useLayoutEffect(() => {
    if (!asked.current) return
    const state = saving[asked.current.place]?.state
    // It is over as well once "Saved" has gone.
    if (state === 'refused' || (state === undefined && asked.current.isSpokenOf)) asked.current = null
    else if (state !== undefined) asked.current.isSpokenOf = true
  })
  return {
    did: (place: Place, what: string) => {
      asked.current = { place, what, isSpokenOf: false }
    },
    isMine: (what: string) => asked.current?.what === what,
  }
}

/** The menu of the whole issue: what an action leads back to if its own place has gone. */
export const issueMenu = () => activeScreen().querySelector<HTMLElement>('.issue-head-menu button')

/** Somebody's words inside a sentence of ours. A list or a title would look odd in quotes. */
export function quotedText(text: string): string {
  return /[\r\n]|^\s*(?:[-*+>#|]|\d+[.)])\s/.test(text) ? text : `“${text}”`
}
