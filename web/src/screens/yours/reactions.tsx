import { useRef, useState } from 'react'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { IconButton, MayBeOff } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { MenuItem, MenuLines } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { called } from '../issue/happened.ts'
import { byName, emoji, near } from './emoji.ts'
import type { Emoji, Reaction } from './made-of.ts'
import './reactions.css'

export const allEmoji = [...near.map((one) => ({ ...one, words: [] })), ...emoji]

export function marksOn(marks: IssueView['reactions'], comment: number | null, going: (emoji: string) => boolean): Reaction[] {
  const groups = new Map<string, string[]>()
  for (const mark of marks ?? []) {
    if (mark.comment !== comment) continue
    groups.set(mark.emoji, [...(groups.get(mark.emoji) ?? []), mark.by])
  }
  return Array.from(groups, ([emoji, by]) => ({ emoji, by: by.map(called), mine: by.includes('owner'), isGoing: going(emoji) }))
}

interface ReactionsProps {
  /** What they are under, for VoiceOver: "the comment by agent-a". */
  about: string
  marks: readonly Reaction[]
  all: readonly Emoji[]
  onReact: (emoji: string, then: () => void) => void
  onTakeBack: (emoji: string, then: () => void) => void
  /** The server's no, in its own words. */
  refused?: string | undefined
}

/** A press toggles only your own mark. A reaction never answers a question. */
export function Reactions({ about, marks, all, onReact, onTakeBack, refused }: ReactionsProps) {
  const [isOpen, setOpen] = useState(false)
  const [says, setSays] = useState('')
  /** What was tried here last. A no is about that. */
  const [tried, setTried] = useState<'add' | 'take back'>('add')
  // One that is taken back goes: the next one gets the focus as a line, and never a button.
  const list = useNextLine()
  const add = useRef<HTMLButtonElement>(null)
  const nameOf = (emoji: string) => [...near, ...all].find((one) => one.emoji === emoji)?.name ?? emoji
  /** The same one again takes it back. While it is on its way nothing more is sent. */
  const turn = (emoji: string) => {
    const mark = marks.find((one) => one.emoji === emoji)
    if (mark?.isGoing) return
    const its = mark && mark.mine !== false
    setTried(its ? 'take back' : 'add')
    setSays('')
    const send = its ? onTakeBack : onReact
    send(emoji, () => { setSays(its ? `${nameOf(emoji)} removed` : `${nameOf(emoji)} added`) })
  }
  return (
    <div className="reactions">
      <ul ref={list} aria-label={`Reactions to ${about}`}>
        {marks.map(({ emoji, by, mine = true, isGoing = false }) => (
          <li key={emoji} data-key={emoji} title={by?.join(', ')}>
            <MayBeOff
              className="reaction"
              aria-label={`${mine ? 'Remove' : 'Add'} ${nameOf(emoji)}${by ? `, ${by.join(', ')}` : ''}`}
              isPending={isGoing}
              onPress={() => {
                turn(emoji)
              }}
            >
              <span aria-hidden="true">{emoji}{by && by.length > 1 ? ` ${String(by.length)}` : null}</span>
            </MayBeOff>
          </li>
        ))}
        <li data-key="add">
          <Popup
            label="Add a reaction"
            side="top start"
            width={316}
            isOpen={isOpen}
            onOpenChange={setOpen}
            returnTo={() => add.current}
            button={
              <IconButton ref={add} icon="smile" iconSize={17} label={`Add a reaction to ${about}`} />
            }
          >
            <Picks
              all={all}
              has={marks.filter(({ mine }) => mine !== false).map(({ emoji }) => emoji)}
              onPick={(emoji) => {
                turn(emoji)
                setOpen(false)
              }}
              onClose={() => {
                setOpen(false)
              }}
            />
          </Popup>
        </li>
      </ul>
      <Refused what={tried === 'add' ? 'Not added.' : 'Reaction not removed.'}>{refused}</Refused>
      <p role="status" className="unseen">{refused === undefined && says}</p>
    </div>
  )
}

interface PicksProps {
  all: readonly Emoji[]
  /** Those that are there already. */
  has: readonly string[]
  onPick: (emoji: string) => void
  onClose: () => void
}

/** Six at once, and all others by their name. */
function Picks({ all, has, onPick, onClose }: PicksProps) {
  const [typed, setTyped] = useState('')
  const found = byName(all, typed)
  return (
    <div className="reaction-picks">
      <div className="reaction-near" role="group" aria-label="Quick reactions">
        {near.map(({ emoji, name }) => (
          <ToggleButton
            key={emoji}
            className="reaction-pick"
            aria-label={name}
            isSelected={has.includes(emoji)}
            onChange={() => {
              onPick(emoji)
            }}
          >
            <span aria-hidden="true">{emoji}</span>
          </ToggleButton>
        ))}
      </div>
      <MenuLines
        label="Emoji"
        search="Find a reaction by name"
        onSearch={setTyped}
        filter={false}
        lines={typed}
        startsAtFirst
        nothing={typed.trim() === '' ? 'Try “sheep” or “rocket”.' : 'No matching reactions.'}
        foot="A reaction doesn’t answer a question or approve work."
        onClose={onClose}
      >
        {found.map(({ emoji, name }) => (
          <MenuItem
            key={emoji}
            text={name}
            icon={<span className="reaction-found" aria-hidden="true">{emoji}</span>}
            right={<span className="reaction-enter"><Keys press={['Enter']} /></span>}
            onAction={() => {
              onPick(emoji)
            }}
          >
            {name}
          </MenuItem>
        ))}
      </MenuLines>
    </div>
  )
}
