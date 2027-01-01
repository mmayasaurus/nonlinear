import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, Day, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { AllOff } from '../../parts/off.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Op } from '../../wire/Op.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { notesOfThisWindow } from '../new/notes.ts'
import { useGoesOn } from '../panes/goes-on.ts'
import { aboutOf, type FromStore } from '../panes/store.ts'
import { linesOf, shortText, type BrainLine } from './line.ts'
import './brain.css'

export interface BrainProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useField' | 'useAllDrafts' | 'write' | 'edit'> {
  /** `agreement` of it is "How to work here". */
  project: ProjectView
  lines: readonly BrainLine[]
  found?: string
  /** The numbers of all lines that there are, of every project. For new words whose line isn't
      among `lines`: only by this it is known that it has gone. Nothing as long as nobody knows. */
  everywhere?: ReadonlySet<number> | undefined
  crew: readonly CrewView[]
  /** The page of an issue. Nothing if these words name none. */
  hrefOf: (issue: string) => string | undefined
  /** The page "Rules", with this project chosen. */
  rulesHref?: string
  /** Like "2026-12-26": for what is due for a new check. */
  today: string
  /** Puts a line in the trash. It fails with the server's words if the server says no.
      Without it the menu of a line doesn't offer that. */
  onTrash?: (line: number) => Promise<unknown>
  off?: string | undefined
}

/** The page "Shared brain" of a project, below the project's head: how to work here, what is
    settled, and what agents have learned.

    Words that somebody writes are drafts of the store. A text of something that is there, such
    as "How to work here" or the words of a line, is a field of the store: it says what stood
    there when the writing began, so nothing that somebody else changed meanwhile is written
    over without a question. */
export function Brain(props: BrainProps) {
  // Another project begins anew: nothing is carried over, not an open field and not what was typed.
  return <Inside key={props.project.id} {...props} />
}

function Inside(props: BrainProps) {
  const { lines } = props
  const [rules, decisions, learned] = (['rule', 'decision', 'learned'] as const).map((kind) => linesOf(lines, kind))
  // If the project goes while somebody writes here, the page has the focus, and the keys rest.
  const box = useGoesAway<HTMLDivElement>()
  const reached = useRef<string | undefined>(undefined)
  const stayHere = () => { reached.current = props.found }
  useLayoutEffect(() => { reached.current = undefined }, [props.found])
  const hasMatch = props.found !== undefined && lines.some(({ id }) => String(id) === props.found)
  useLayoutEffect(() => {
    if (!hasMatch || reached.current === props.found) return
    const frame = requestAnimationFrame(() => {
      // A late answer must leave somebody who has started working here alone.
      if (reached.current === props.found) return
      reached.current = props.found
      if (document.activeElement !== document.body && document.activeElement !== box.current?.closest('main')) return
      const line = box.current?.querySelector<HTMLElement>('.brain-lines > [data-match]')
      line?.scrollIntoView({ block: 'center' })
      line?.focus({ preventScroll: true })
    })
    return () => { cancelAnimationFrame(frame) }
  }, [box, props.found, hasMatch])
  return (
    <div ref={box} className="brain-around" onPointerDownCapture={stayHere} onKeyDownCapture={stayHere} onWheelCapture={stayHere}>
      <Scroller label="Shared brain" className="brain" place="brain">
        <Lost {...props} />
        <div className="brain-columns">
          <section>
            <div className="brain-head">
              <h2>How to work here</h2>
              {props.rulesHref !== undefined && <TextLink href={props.rulesHref}>Your rules for this project</TextLink>}
            </div>
            <p className="brain-sub">Every agent reads this before it starts.</p>
            <Agreement {...props} />
            <Adding {...props} there={rules ?? []} kind="rule" head={<h3>Rules</h3>} words="Add a rule" does="Every agent gets this in its next brief." />
            <Lines {...props} lines={rules ?? []} nothing="No rules yet." />
          </section>
          <section>
            <Adding
              {...props}
              there={decisions ?? []}
              kind="decision"
              head={<h2>Decisions</h2>}
              words="Add one"
              does="Agents get this in the brief for each relevant issue."
              sub="Saved answers help agents avoid repeating questions."
            />
            <Lines {...props} lines={decisions ?? []} nothing="No decisions yet. Your answers to agents are saved here." />
          </section>
          <section>
            <Adding
              {...props}
              there={learned ?? []}
              kind="learned"
              head={<h2>What agents have learned</h2>}
              words="Add a fact"
              does="Agents can find this fact when they work on a related issue."
              sub="Everyone on this project can use these facts."
            />
            <Lines {...props} lines={learned ?? []} nothing="No notes yet." />
          </section>
        </div>
      </Scroller>
    </div>
  )
}

type All = Omit<BrainProps, 'lines'>

/** The number of the line that a draft is about. */
export function factOf(about: string): number | undefined {
  const [, id] = /^fact-(\d+)$/.exec(about) ?? []
  return id === undefined ? undefined : Number(id)
}

// A line can go while the page is closed. Keep its project in the draft's name.
const textIn = (project: number) => `text.${String(project)}`

/** New words for a line that was taken away while they were written: an answer that is taken
    back takes its decision along. An older draft has no project in its name. Then only a look at
    the lines of every project says whether its line has gone, and it shows in all of them. */
function Lost({ project, lines, everywhere, useAllDrafts, write }: BrainProps) {
  const all = useAllDrafts()
  const now = new Set(lines.map(({ id }) => aboutOf({ fact: id })))
  const drafts = Object.fromEntries(all.flatMap(({ about, name, from, text }) => {
    const id = factOf(about)
    if (id === undefined) return []
    const isHere = name === textIn(project.id) || (name === 'text' && everywhere !== undefined && !everywhere.has(id))
    return isHere ? [[`${about} ${name}`, { from, text }]] : []
  }))
  const put = (key: string, text: string | null) => {
    const [about = '', name = ''] = key.split(' ')
    write(about, name, text)
  }
  return (
    <YouWereWriting
      drafts={drafts}
      gone={(key) => {
        const [about = '', name] = key.split(' ')
        if (now.has(about)) return null
        return name === 'text' ? 'new words for a line of the shared brain. Its project is unknown' : 'new words for a line that was taken away since'
      }}
      write={put}
      throwAway={(key) => { put(key, null) }}
    />
  )
}

interface WritingProps {
  label: string
  value: string
  onChange: (text: string) => void
  lines: number
  press: string
  /** What happens when it is saved. */
  does: string
  /** Why it can't be saved as it is. Nothing if it can. */
  why?: string | undefined
  isSame: boolean
  isSaving?: boolean
  refused?: string | undefined
  /** `closes` has to be called right before this closes because of it. */
  onSave: (closes: () => void) => void
  /** Closes it. What was written stays a draft. */
  onCancel: () => void
  returnTo: ReturnTo
  off: string | undefined
}

/** A text while it is written. "Cancel" and Esc keep it as a draft, and the button that opens
    it again says so. The field takes letters while something is on its way. */
function Writing({ label, value, onChange, lines, press, does, why, isSame, isSaving = false, refused, onSave, onCancel, returnTo, off }: WritingProps) {
  const sentIt = useSentIt(isSaving)
  const box = useGoesAway<HTMLDivElement>(returnTo, sentIt.isOwn)
  const save = () => {
    if (isSame || why !== undefined || off !== undefined || isSaving) return
    sentIt.sent()
    onSave(sentIt.taken)
  }
  const cancel = () => {
    // Whoever closes it isn't in the middle of a word.
    sentIt.sent()
    sentIt.taken()
    onCancel()
  }
  return (
    <div
      ref={box}
      className="brain-writing"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.metaKey) save()
        else if (event.key === 'Escape') cancel()
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      <Field label={label} hideLabel lines={lines} look="medium" autoFocus off={whileAway(off)} value={value} onChange={(text) => {
        sentIt.typed()
        onChange(text)
      }} error={why} />
      <Refused what="Not saved." isKept>{refused}</Refused>
      <div className="brain-writing-acts">
        <p>{does}</p>
        <Button size="small" onPress={cancel}>Cancel</Button>
        <Button size="small" look="primary" isDisabled={isSame || why !== undefined} isPending={isSaving} off={off} keys="⌘ Enter" onPress={save}>{press}</Button>
      </div>
    </div>
  )
}

function Agreement({ project, off, useField }: All) {
  const writing = useField({ project: project.id }, 'agreement', project.agreement)
  const [isOpen, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const open = () => {
    setOpen(true)
  }
  if (isOpen) {
    return (
      <Writing
        label="How to work here"
        value={writing.value}
        onChange={writing.onChange}
        lines={4}
        press="Save"
        does="The next brief will include your edits."
        isSame={writing.value.trim() === project.agreement.trim()}
        onSave={(closes) => {
          writing.saveShown()
          closes()
          setOpen(false)
        }}
        onCancel={() => {
          setOpen(false)
        }}
        returnTo={() => button.current}
        off={off}
      />
    )
  }
  return (
    <>
      {project.agreement.trim() === '' ? (
        <Empty title="No instructions yet.">Set ground rules for everyone. Who makes decisions? How should agents write? What should they never do?</Empty>
      ) : (
        // With the keyboard there is the button below.
        <div
          className="agreement"
          data-takes-press
          onClick={(event) => {
            const isOther = event.target instanceof Element && event.target.closest('a, button')
            if (offToWrite(off) === undefined && !isOther && getSelection()?.isCollapsed !== false) open()
          }}
        >
          <Markdown text={project.agreement} />
        </div>
      )}
      <p className="brain-hint">
        <Button ref={button} look="text" size="small" off={offToWrite(off)} onPress={open}>
          {writing.isWritten ? 'Resume draft' : project.agreement.trim() === '' ? 'Write' : 'Edit'}
        </Button>
        {writing.isWritten ? 'Changes aren’t saved yet.' : 'The next brief will include your edits.'}
      </p>
    </>
  )
}

interface AddingProps extends All {
  /** Those that there are already. */
  there: readonly BrainLine[]
  kind: BrainLine['kind']
  head: ReactNode
  sub?: string
  words: string
  does: string
}

function Adding({ kind, there, head, sub, words, does, project, off, useSend, useUnsaved, useDrafts }: AddingProps) {
  const name = `new ${kind}`
  const writing = useDrafts(aboutOf({ project: project.id }))
  const sending = useSend()
  const text = textOf(writing, name)
  const op: Op = { learn: { kind, text: text.trim(), source: null, project: project.id } }
  // Also if it was sent before somebody looked at something else and came back.
  const isGoing = isOnItsWay(useUnsaved(), op) || sending.isSaving
  /** What the field says at the moment when the answer comes. */
  const now = useRef(text)
  useLayoutEffect(() => {
    now.current = text
  })
  const [isOpen, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  // After a reload only a send from this field counts. The same rule can be inherited.
  const key = `${String(project.id)}.${kind}`
  const [notes] = useState(() => notesOfThisWindow('brain'))
  const [before, setBefore] = useState(() => notes.all()[key])
  const isThere = !isOpen && !isGoing && text !== '' && before?.texts.text === text
    && there.some((line) => line.project === project.id && line.text.trim() === text.trim())
  const { putAway } = writing
  useEffect(() => {
    if (!isThere) return
    notes.drop(key)
    putAway(name, text)
  }, [isThere, putAway, name, text, notes, key])
  const isBegun = text !== '' && !isThere
  return (
    <>
      <div className="brain-head">
        {head}
        <Button
          ref={button}
          look="quiet"
          size="small"
          icon="plus"
          off={offToWrite(off)}
          label={isBegun ? `Resume draft: ${words.toLowerCase()}` : undefined}
          onPress={() => {
            setOpen(true)
          }}
        >
          {isBegun ? 'Resume draft' : words}
        </Button>
      </div>
      {sub && <p className="brain-sub">{sub}</p>}
      {isOpen && (
        <Writing
          label={words}
          value={text}
          onChange={(now) => {
            letGoOfNo(sending)
            if (before) {
              notes.drop(key)
              setBefore(undefined)
            }
            writing.write(name, now)
          }}
          lines={2}
          press="Add it"
          does={does}
          isSame={text.trim() === ''}
          isSaving={isGoing}
          refused={sending.refused}
          onSave={(closes) => {
            const request = crypto.randomUUID()
            notes.put(key, { request, op, texts: { text } })
            sending.send(op, () => {
              notes.drop(key)
              // Whoever has written on meanwhile goes on with what is left.
              const isSame = now.current === text
              writing.putAway(name, text)
              if (!isSame) return
              closes()
              setOpen(false)
            }, { request, isRepeat: false })
          }}
          onCancel={() => {
            setOpen(false)
          }}
          returnTo={() => button.current}
          off={off}
        />
      )}
    </>
  )
}

function Lines({ lines, nothing, ...all }: All & { lines: readonly BrainLine[]; nothing: string }) {
  const list = useNextLine()
  if (lines.length === 0) return <p className="brain-nothing">{nothing}</p>
  return (
    <ul ref={list} className="brain-lines">
      {lines.map((line) => <Line key={line.id} {...all} line={line} />)}
    </ul>
  )
}

const kinds: Record<BrainLine['kind'], string> = { rule: 'This rule', decision: 'This decision', learned: 'What was learned' }

/** Who checked a line, as an edit names it: a name, `owner`, or nobody. */
const checkedBy = (line: BrainLine) => (line.checked_at === null ? null : (line.checked_by ?? 'owner'))

function Line({ project, line, found, crew, today, off, hrefOf, useField, edit, onTrash }: All & { line: BrainLine }) {
  const what = { fact: line.id }
  const scope = line.project !== null || line.team === undefined ? undefined : line.team === null ? 'the whole workspace' : `the whole ${line.team} team`
  const writing = useField(what, 'text', line.text, textIn(project.id))
  const [isOpen, setOpen] = useState(false)
  const [isPicking, setPicking] = useState(false)
  const [refused, setRefused] = useState<string>()
  const button = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLSpanElement>(null)
  // A second change right after the first goes on from what was sent, not from what shows.
  const checked = useGoesOn(checkedBy(line))
  const again = useGoesOn(line.check_again_on)
  const change = (field: 'checked_by' | 'check_again_on', to: string | null) => {
    const one = field === 'checked_by' ? checked : again
    // Checking it once more on another day is a new check.
    if (off !== undefined || (field === 'check_again_on' && one.now === to)) return
    const from = one.now
    const over = one.sent(to)
    // If the server says no, the window says so and why, and the line shows what is there.
    edit([{ what, changes: [{ field, from, to }] }]).then(over, over)
  }
  if (isOpen) {
    return (
      <li data-key={line.id}>
        <Writing
          label={kinds[line.kind]}
          value={writing.value}
          onChange={writing.onChange}
          lines={2}
          press="Save"
          does={scope ? `Your edits apply to ${scope}.` : 'Future briefs will include your edits.'}
          why={writing.value.trim() === '' ? 'Enter text or move this entry to Trash.' : undefined}
          isSame={writing.value.trim() === line.text.trim()}
          onSave={(closes) => {
            writing.saveShown()
            closes()
            setOpen(false)
          }}
          onCancel={() => {
            setOpen(false)
          }}
          returnTo={() => button.current}
          off={off}
        />
      </li>
    )
  }
  return (
    <li data-key={line.id} data-match={found === String(line.id) || undefined} tabIndex={-1}>
      {line.kind === 'learned' && line.author !== null && (
        <Portrait name={line.author} face={crew.find(({ name }) => name === line.author)?.portrait} size={28} silent />
      )}
      <div className="brain-line">
        <div className={line.kind === 'learned' ? 'brain-text' : 'brain-text brain-text-ours'}>{line.outside && <FromOutside />}<Markdown text={shortText(line)} outside={line.outside ?? false} /></div>
        <div className="brain-by">
          {scope && <strong>Applies to {scope}. </strong>}
          <By line={line} hrefOf={hrefOf} />
        </div>
        <Checked line={line} today={today} />
        {writing.isWritten && <p className="brain-state">Your edits haven’t been saved yet.</p>}
        <Refused what="It is still here.">{refused}</Refused>
      </div>
      <span ref={more} className="brain-more">
        <Menu
          label={kinds[line.kind]}
          width={252}
          button={<IconButton ref={button} icon="more" label={`More about: ${shortText(line).slice(0, 60)}`} size={26} iconSize={17} />}
        >
          <MenuItem icon="write" off={offToWrite(off)} onAction={() => { setOpen(true) }}>{writing.isWritten ? 'Resume editing' : 'Edit text'}</MenuItem>
          <MenuItem icon="check" off={off} onAction={() => { change('checked_by', 'owner') }}>Confirm still accurate</MenuItem>
          <MenuItem icon="calendar" off={off} onAction={() => { setPicking(true) }}>Check again by…</MenuItem>
          {line.asked?.href !== undefined && <MenuItem icon="waiting" href={line.asked.href}>Show the question</MenuItem>}
          {onTrash && (
            <>
              <MenuRule />
              <MenuItem
                icon="trash"
                note={scope && `This affects ${scope}.`}
                off={off}
                onAction={() => {
                  setRefused(undefined)
                  onTrash(line.id).catch((why: unknown) => {
                    setRefused(why instanceof Error ? why.message : String(why))
                  })
                }}
              >
                Move to Trash
              </MenuItem>
            </>
          )}
        </Menu>
        {/* What hangs on a line without a button is off as what is around it. */}
        <AllOff value={off}>
          <DayPick
            label="Check again by"
            anchor={more}
            side="bottom end"
            isOpen={isPicking}
            onOpenChange={setPicking}
            returnTo={() => button.current}
            value={again.now}
            today={today}
            onChange={(day) => {
              setPicking(false)
              change('check_again_on', day)
            }}
          />
        </AllOff>
      </span>
    </li>
  )
}

/** A link, or only the words if there is nothing to lead to. */
function Linked({ href, children }: { href: string | undefined; children: string }) {
  return href === undefined ? <Words>{children}</Words> : <TextLink href={href}><Words>{children}</Words></TextLink>
}

/** "You, yesterday, asked by agent-a. Used by agent-b, 40 min ago" */
function By({ line, hrefOf }: { line: BrainLine; hrefOf: BrainProps['hrefOf'] }) {
  const { author, at, source, asked, last_used_at: usedAt, last_used_by: usedBy } = line
  return (
    <>
      {author === null ? 'You' : <Words>{author}</Words>}
      {line.kind === 'learned' ? (source !== null && <>, from <Linked href={hrefOf(source)}>{source}</Linked></>) : <>, <When at={at} form="on" /></>}
      {asked && <>, <Linked href={asked.href}>{`asked by ${asked.by}`}</Linked></>}
      {'. '}
      {line.reported && 'You haven’t confirmed this answer yet. '}
      {usedAt === null ? 'Not used yet' : usedBy === null ? <>Used <Ago at={usedAt} short /></> : <>Used by <Words>{usedBy}</Words>, <Ago at={usedAt} short /></>}
    </>
  )
}

function Checked({ line, today }: { line: BrainLine; today: string }) {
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
          <span>{isDue ? (day === today ? 'Due for review ' : 'Due for review since ') : 'Check again by '}<Day on={day} form="on" /></span>
        </p>
      )}
    </>
  )
}
