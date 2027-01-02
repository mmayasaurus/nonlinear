import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Problem } from '../panes/sending.tsx'
import { counts, versionsOf } from './ask.tsx'
import { AskWhom, type Askable } from './talk.tsx'
import { ScreenSizes, sizes, type ScreenSize } from './tools.tsx'

// What stands on a canvas with nothing on it: two ways to begin, and three things to begin with. It goes
// with the first tool that is chosen, and nothing in it takes the focus by itself.

type Many = (typeof counts)[number]

/** An issue to begin with. */
export interface Begins {
  id: string
  title: string
}

/** Those that fit what was typed. */
export interface BeginsWith {
  /** `null` while it looks. */
  found: readonly Begins[] | null
  nothing?: string | undefined
  foot?: string | undefined
}

/** How somebody might draw it: a phone, an arrow, a loop around a word. */
const Doodle = () => (
  <svg viewBox="0 0 300 128" aria-hidden="true" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <g stroke="var(--ink)">
      <path d="M31 13Q47 11 64 13Q78 13 78 28L77 102Q77 117 63 116L30 117Q16 116 17 101L16 27Q16 12 33 14" />
      <path d="M28 40q5-6 10 0t10 0t10 0" stroke="var(--mut)" />
      <path d="M31 56L63 57Q69 58 68 65Q68 73 62 74L31 73Q26 73 26 65Q25 57 32 57" />
      <path d="M31 82L63 83Q69 84 68 91Q68 99 62 100L31 99Q26 99 26 91Q25 83 32 83" />
    </g>
    <path d="M30 72L42 58M39 73L52 58M49 73L62 59M59 73L67 63M92 66Q117 53 142 60M142 60L131 53M142 60L131 67" stroke="var(--acc)" />
    <path d="M196 22C238 17 268 36 268 62S242 99 212 98S156 88 156 60S186 20 224 27" stroke="var(--stuck)" />
    <text x="212" y="68" textAnchor="middle" fill="var(--ink)" fontSize="20" transform="rotate(-4 212 68)">like this</text>
  </svg>
)

export function Start({ drafting, returnTo, askable, who, people, issues, onFindIssue, onDraw, onAsk, onPicture, onScreen, onIssue, isSending, problem, off }: {
  drafting: Drafting
  /** Where the focus goes if somebody else draws first, and this goes while it has the focus. */
  returnTo: ReturnTo
  askable: readonly Askable[]
  who: string | null
  people: People
  issues: BeginsWith
  onFindIssue: (typed: string) => void
  onDraw: () => void
  onAsk: (text: string, who: string[], size: ScreenSize) => void
  onPicture: () => void
  onScreen: (size: ScreenSize) => void
  onIssue: (issue: Begins) => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  // The same words as in "Talk": they are still there when an agent draws first, and this goes.
  const text = drafting.drafts['talk']?.text ?? ''
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const [count, setCount] = useState<Many>(3)
  const [size, setSize] = useState('Phone')
  const [query, search] = useState('')
  const find = (typed: string) => { search(typed); onFindIssue(typed) }
  const its = askable.find(({ name }) => name === who)
  const wanted = sizes.find(({ name }) => name === size)
  return (
    <div className="canvas-start" ref={box}>
      <div className="canvas-start-inside">
        <p className="canvas-start-title">What should it look like?</p>
        <div className="canvas-start-cards">
          <section aria-labelledby="canvas-start-draw">
            <h2 id="canvas-start-draw">Draw it yourself</h2>
            <p>Start with a rough sketch. Your agents can build on it.</p>
            <div className="canvas-start-doodle"><Doodle /></div>
            <Button icon="write" size="tall" onPress={onDraw}>Start drawing</Button>
          </section>
          <section aria-labelledby="canvas-start-ask">
            <h2 id="canvas-start-ask">Ask an agent</h2>
            <p>Describe what you’d like to see. You can change it together afterward.</p>
            {askable.length === 0
              ? <p>This team has no agents yet. Add one in Crew and accounts.</p>
              : (
                <>
                  <Field label="What would you like to see?" hideLabel placeholder="What would you like to see?" lines={3} look="medium" value={text} onChange={(to) => { drafting.write('talk', to) }} off={off} />
                  <div className="canvas-start-who">
                    <AskWhom label="Agent" askable={askable} value={who} onChange={(name) => { drafting.write('talk for', name, undefined, 'choice') }} people={people} />
                    <Picker label="Versions" none="Versions" icon="mock" caret choices={counts.map((id) => ({ id, name: versionsOf(id), icon: 'mock' }))} value={count} onChange={setCount} />
                    <Picker label="Size" none="Size" caret choices={sizes.map(({ name, w, h }) => ({ id: name, name, right: `${String(w)} × ${String(h)}` }))} value={size} onChange={setSize} />
                  </div>
                  <p className="canvas-start-says">{its ? <Words>{its.says}</Words> : 'Choose who should draw it.'}</p>
                  <Problem>{problem}</Problem>
                  <Button look="primary" size="tall" isDisabled={text.trim() === '' || who === null} isPending={isSending} off={off} onPress={() => { if (who !== null && wanted) onAsk(text, Array.from({ length: count }, () => who), wanted) }}>{who === null ? 'Ask an agent' : `Ask ${who}`}</Button>
                </>
              )}
          </section>
        </div>
        <div className="canvas-start-with">
          <span>Or</span>
          <Button icon="proof" onPress={onPicture}>Add a picture…</Button>
          <Menu label="Add a blank screen" side="top" width={210} button={<Button icon="mock">Add a blank screen</Button>}>
            <ScreenSizes onScreen={onScreen} />
          </Menu>
          {(query !== '' || (issues.found?.length ?? 0) > 0) && (
            <Menu label="Start from an issue" side="top" width={360} search="Find an issue" filter={false} searchNote="Issue number or text" onSearch={find} nothing={issues.nothing} foot={issues.foot} button={<Button icon="todo">Start from an issue…</Button>}>
              {(issues.found ?? []).map((issue) => <MenuItem key={issue.id} id={issue.id} text={`${issue.id} ${issue.title}`} right={issue.id} onAction={() => { onIssue(issue) }}><Words>{issue.title}</Words></MenuItem>)}
            </Menu>
          )}
        </div>
        <p className="canvas-start-drop">You can also drop a picture anywhere on this page.</p>
      </div>
    </div>
  )
}
