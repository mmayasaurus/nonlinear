import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, Day, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { useToday } from './today.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { Problem, useSending, type Drafts } from '../panes/sending.tsx'
import { linesOf, shortText, type BrainLine } from './line.ts'
import './brain.css'

export interface BrainProps extends Drafts {
  /** `agreement` of it is "How to work here". */
  project: ProjectView
  lines: readonly BrainLine[]
  crew: readonly CrewView[]
  hrefOf: (issue: string) => string
  /** The text that stood there when the owner began goes along, so that nothing that somebody
      else changed meanwhile is written over without a word. */
  onAgreement: (text: string, before: string) => Promise<void>
  onAdd: (kind: 'rule' | 'decision', text: string) => Promise<void>
  onChange: (line: number, text: string, before: string) => Promise<void>
  /** "I checked it: still right." */
  onChecked: (line: number) => Promise<void>
  /** `null` takes the day away. */
  onCheckAgain: (line: number, day: string | null) => Promise<void>
  onTrash: (line: number) => Promise<void>
  off?: string | undefined
}

/** The page "Shared brain" of a project, below the project's head: how to work here, what is
    settled, and what agents have learned. */
export function Brain(props: BrainProps) {
  const { lines } = props
  const sending = useSending()
  const [rules, decisions, learned] = (['rule', 'decision', 'learned'] as const).map((kind) => linesOf(lines, kind))
  const all = { ...props, ...sending }
  return (
    <Scroller label="Shared brain" className="brain">
      <div className="brain-columns">
        <section>
          <div className="brain-head"><h2>How to work here</h2></div>
          <p className="brain-sub">Every agent reads this before it starts.</p>
          <Agreement {...all} />
          <Adding {...all} kind="rule" head={<h3>Rules</h3>} words="Add a rule" does="Every agent has it in its next brief." />
          <Lines {...all} lines={rules ?? []} nothing="There is no rule yet. A rule is for every issue of this project." />
        </section>
        <section>
          <Adding
            {...all}
            kind="decision"
            head={<h2>Decisions</h2>}
            words="Add one"
            does="Agents get it in the brief of an issue that it fits."
            sub="Settled, so that nobody asks again."
          />
          <Lines {...all} lines={decisions ?? []} nothing="Nothing is settled yet. Each answer that you give an agent is kept here." />
        </section>
        <section>
          <div className="brain-head"><h2>What agents have learned</h2></div>
          <p className="brain-sub">Written by one, used by all.</p>
          <Lines {...all} lines={learned ?? []} nothing="Nobody has written anything down yet." />
        </section>
      </div>
    </Scroller>
  )
}

type All = Omit<BrainProps, 'lines'> & ReturnType<typeof useSending>

/** Gives the focus back to a button when the field that it opened is gone. */
function useBack(isOpen: boolean) {
  const button = useRef<HTMLButtonElement>(null)
  const was = useRef(isOpen)
  useEffect(() => {
    if (was.current && !isOpen && document.activeElement === document.body) button.current?.focus()
    was.current = isOpen
  }, [isOpen])
  return button
}

interface WritingProps extends Pick<All, 'drafts' | 'onDraft' | 'off' | 'send' | 'stateOf'> {
  label: string
  /** Of the draft. */
  of: string
  /** What stands there now. */
  before: string
  lines: number
  press: string
  /** What happens when it is saved. */
  does: string
  onSave: (text: string) => Promise<void>
  onEnd: () => void
}

/** A text while it is written. Until it is saved or canceled it is a draft. */
function Writing({ label, of, before, lines, press, does, onSave, onEnd, drafts, onDraft, off, send, stateOf }: WritingProps) {
  const text = drafts[of] ?? before
  const { isSending, problem } = stateOf(of)
  const isSame = text.trim() === before.trim() || text.trim() === ''
  const save = () => {
    if (isSame || off !== undefined) return
    send(of, () => onSave(text.trim()), () => {
      onDraft(of, null)
      onEnd()
    })
  }
  return (
    <div className="brain-writing">
      <Field
        label={label}
        hideLabel
        lines={lines}
        look="medium"
        autoFocus
        value={text}
        isReadOnly={isSending}
        onChange={(now) => {
          onDraft(of, now)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.metaKey) save()
          else event.continuePropagation()
        }}
      />
      <Problem kept>{problem}</Problem>
      <div className="brain-writing-acts">
        <p>{does}</p>
        <Button
          size="small"
          isDisabled={isSending}
          onPress={() => {
            onDraft(of, null)
            onEnd()
          }}
        >
          Cancel
        </Button>
        <Button size="small" look="primary" isDisabled={isSame} isPending={isSending} off={off} onPress={save}>{press}</Button>
      </div>
    </div>
  )
}

function Agreement(all: All) {
  const { project, drafts, off, onAgreement } = all
  const of = `agreement-${String(project.id)}`
  const [before, setBefore] = useState(drafts[of] === undefined ? null : project.agreement)
  const button = useBack(before !== null)
  const open = () => {
    setBefore(project.agreement)
  }
  if (before !== null) {
    return (
      <Writing
        {...all}
        label="How to work here"
        of={of}
        before={before}
        lines={4}
        press="Save"
        does="The next brief has the new words."
        onSave={(text) => onAgreement(text, before)}
        onEnd={() => {
          setBefore(null)
        }}
      />
    )
  }
  return (
    <>
      {project.agreement.trim() === '' ? (
        <Empty title="Nothing is written down yet.">Say what counts for everybody here: who decides, how to write, what never to do.</Empty>
      ) : (
        // With the keyboard there is the button below.
        <div
          className="agreement"
          onClick={(event) => {
            const isOther = event.target instanceof Element && event.target.closest('a, button')
            if (off === undefined && !isOther && getSelection()?.isCollapsed !== false) open()
          }}
        >
          <Markdown text={project.agreement} />
        </div>
      )}
      <p className="brain-hint">
        <Button ref={button} look="text" size="small" off={off} onPress={open}>
          {project.agreement.trim() === '' ? 'Write it' : 'Change it'}
        </Button>
        The next brief has the new words.
      </p>
    </>
  )
}

interface AddingProps extends All {
  kind: 'rule' | 'decision'
  head: ReactNode
  sub?: string
  words: string
  does: string
}

function Adding({ kind, head, sub, words, does, ...all }: AddingProps) {
  const of = `new-${kind}-${String(all.project.id)}`
  const [isOpen, setOpen] = useState(all.drafts[of] !== undefined)
  const button = useBack(isOpen)
  return (
    <>
      <div className="brain-head">
        {head}
        <Button
          ref={button}
          look="quiet"
          size="small"
          icon="plus"
          off={all.off}
          onPress={() => {
            setOpen(true)
          }}
        >
          {words}
        </Button>
      </div>
      {sub && <p className="brain-sub">{sub}</p>}
      {isOpen && (
        <Writing
          {...all}
          label={words}
          of={of}
          before=""
          lines={2}
          press="Add it"
          does={does}
          onSave={(text) => all.onAdd(kind, text)}
          onEnd={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

function Lines({ lines, nothing, ...all }: All & { lines: readonly BrainLine[]; nothing: string }) {
  if (lines.length === 0) return <p className="brain-nothing">{nothing}</p>
  return (
    <ul className="brain-lines">
      {lines.map((line) => <Line key={line.id} {...all} line={line} />)}
    </ul>
  )
}

const kinds: Record<BrainLine['kind'], string> = { rule: 'This rule', decision: 'This decision', learned: 'What was learned' }

function Line({ line, ...all }: All & { line: BrainLine }) {
  const { crew, drafts, off, send, stateOf, onChange, onChecked, onCheckAgain, onTrash } = all
  const of = `brain-${String(line.id)}`
  const [before, setBefore] = useState(drafts[of] === undefined ? null : line.text)
  const [isPicking, setPicking] = useState(false)
  const button = useBack(before !== null)
  const more = useRef<HTMLSpanElement>(null)
  // The words that are being written have a draft of this key, and a problem of their own.
  const act = `act-${of}`
  const { problem } = stateOf(act)
  if (before !== null) {
    return (
      <li>
        <Writing
          {...all}
          label={kinds[line.kind]}
          of={of}
          before={before}
          lines={2}
          press="Save"
          does="Briefs have the new words from now on."
          onSave={(text) => onChange(line.id, text, before)}
          onEnd={() => {
            setBefore(null)
          }}
        />
      </li>
    )
  }
  return (
    <li>
      {line.kind === 'learned' && line.author !== null && (
        <Portrait name={line.author} face={crew.find(({ name }) => name === line.author)?.portrait} size={28} silent />
      )}
      <div className="brain-line">
        <div className={line.kind === 'learned' ? 'brain-text' : 'brain-text brain-text-ours'}><Markdown text={shortText(line)} /></div>
        <div className="brain-by"><By line={line} hrefOf={all.hrefOf} /></div>
        <Checked line={line} />
        <Problem>{problem}</Problem>
      </div>
      <span ref={more} className="brain-more">
        <Menu
          label={kinds[line.kind]}
          width={252}
          button={<IconButton ref={button} icon="more" label={`More about: ${shortText(line).slice(0, 60)}`} size={26} iconSize={17} />}
        >
          <MenuItem icon="write" off={off} onAction={() => { setBefore(line.text) }}>Change its words</MenuItem>
          <MenuItem icon="check" off={off} onAction={() => { send(act, () => onChecked(line.id)) }}>I checked it: still right</MenuItem>
          <MenuItem icon="calendar" off={off} onAction={() => { setPicking(true) }}>Check it again by…</MenuItem>
          {line.asked && <MenuItem icon="waiting" href={line.asked.href}>Show the question</MenuItem>}
          <MenuRule />
          <MenuItem icon="trash" off={off} onAction={() => { send(act, () => onTrash(line.id)) }}>Put it in the trash</MenuItem>
        </Menu>
        <DayPick
          label="Check it again by"
          anchor={more}
          side="bottom end"
          isOpen={isPicking}
          onOpenChange={setPicking}
          returnTo={() => button.current}
          value={line.check_again_on}
          onChange={(day) => {
            setPicking(false)
            send(act, () => onCheckAgain(line.id, day))
          }}
        />
      </span>
    </li>
  )
}

/** "You, yesterday, asked by agent-a. Used by agent-b, 40 min ago" */
function By({ line, hrefOf }: { line: BrainLine; hrefOf: BrainProps['hrefOf'] }) {
  const { author, at, source, asked, last_used_at: usedAt, last_used_by: usedBy } = line
  return (
    <>
      {author === null ? 'You' : <Words>{author}</Words>}
      {line.kind === 'learned' ? (source !== null && <>, from <TextLink href={hrefOf(source)}>{source}</TextLink></>) : <>, <When at={at} form="on" /></>}
      {asked && <>, <TextLink href={asked.href}><Words>{`asked by ${asked.by}`}</Words></TextLink></>}
      {'. '}
      {usedAt === null ? 'Not used yet' : usedBy === null ? <>Used <Ago at={usedAt} short /></> : <>Used by <Words>{usedBy}</Words>, <Ago at={usedAt} short /></>}
    </>
  )
}

function Checked({ line }: { line: BrainLine }) {
  const today = useToday()
  const day = line.check_again_on
  const isDue = day !== null && day <= today
  return (
    <>
      {line.checked_at !== null && !isDue && (
        <p className="brain-state">
          <Icon name="check" size={15} />
          <span>Checked by {line.checked_by === null ? 'you' : <Words>{line.checked_by}</Words>}, <When at={line.checked_at} form="on" /></span>
        </p>
      )}
      {day !== null && (
        <p className={isDue ? 'brain-state brain-state-due' : 'brain-state'}>
          <Icon name="calendar" size={15} />
          <span>{isDue ? (day === today ? 'Due for a new check ' : 'Due for a new check since ') : 'Check again by '}<Day on={day} form="on" /></span>
        </p>
      )}
    </>
  )
}
