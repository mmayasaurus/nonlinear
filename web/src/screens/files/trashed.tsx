import { useLayoutEffect, useRef } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import { NoFile } from './no-file.tsx'
import { Since, whoIs } from './said.tsx'
import './files.css'

interface ProofInTrashProps {
  /** A line of "done means" that is met. Its file is its `gone_file`: in the trash, or removed
      for good. */
  line: DoneMeans
  /** Takes the file out of the trash again. Never asked for one that was removed for good. */
  onPutBack: () => void
  off?: string | undefined
}

/** What stands at a place of a list now, made ready to take the focus. */
function nowAt(list: HTMLElement, at: number): HTMLElement {
  const now = list.children[at]
  const to = now instanceof HTMLElement ? now : list
  if (!to.hasAttribute('tabindex')) to.tabIndex = -1
  return to
}

/** A line of "done means" whose proof isn't there any more. It stays met, and says so. */
export function ProofInTrash({ line, onPutBack, off }: ProofInTrashProps) {
  // Once the file is back, the line with its file stands here instead. That one gets the focus,
  // or the list if the line is gone.
  const place = useRef<{ list: HTMLElement; at: number } | null>(null)
  const goes = useGoesAway<HTMLLIElement>(() => (place.current ? nowAt(place.current.list, place.current.at) : null))
  useLayoutEffect(() => {
    const line = goes.current
    const list = line?.parentElement
    if (line && list) place.current = { list, at: [...list.children].indexOf(line) }
  })
  return (
    <li className="proof-gone" ref={goes}>
      <StatusMark kind="done" size={20} name="Shown to work" />
      <div>
        <strong><Words>{line.text}</Words></strong>
        <p>
          Shown{line.by !== null && ` by ${whoIs(line.by)}`}
          {line.met_at !== null && <>, <Since at={line.met_at} /></>}
          {line.gone_file && <>, with <NoFile file={line.gone_file} /></>}
        </p>
      </div>
      {line.gone_file?.removed === false && <Button size="small" icon="undo" off={off} label={`Put it back: the file that shows “${line.text}”`} onPress={() => { onPutBack() }}>Put it back</Button>}
    </li>
  )
}
