import { Fragment, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { DropZone } from 'react-aria-components/DropZone'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { Button as Pressed } from 'react-aria-components/Button'
import { ListBox, ListBoxItem } from 'react-aria-components/ListBox'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { lettersAreShortcuts, useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Chosen, Menu, MenuItem } from '../../parts/menu.tsx'
import { useOff } from '../../parts/off.tsx'
import { Popup } from '../../parts/popup.tsx'
import { codeFonts, fonts } from '../../theme/fonts.ts'
import type { FontRef, Job, OwnFont, WholeLook } from '../yours/made-of.ts'
import { Rename } from '../yours/rename.tsx'
import { problemOf } from './font-file.ts'
import { stackOf } from './wear.ts'

/** The parts of the app that can have a font of their own, each with a few words of it. */
const parts: readonly { job: Exclude<Job, 'app'>; name: string; words: string }[] = [
  { job: 'head', name: 'Headings', words: 'Claims and status' },
  { job: 'side', name: 'Sidebar and menus', words: 'Waiting on you' },
  { job: 'list', name: 'Issue lists and cards', words: 'Two agents can’t claim the same issue' },
  { job: 'docs', name: 'Docs and messages', words: 'A quiet agent gives its issue back.' },
  { job: 'button', name: 'Buttons', words: 'Start with a brief' },
  { job: 'code', name: 'Code and files', words: 'claim 14' },
]
const forJob: Record<Job, string> = { app: 'the whole app', head: 'headings', side: 'the sidebar and menus', list: 'issue lists and cards', docs: 'docs and messages', button: 'buttons', code: 'code and files' }

const SAME = 'same'
const idOf = (ref: FontRef) => ('own' in ref ? `own ${String(ref.own)}` : ref.built)
const refOf = (id: string): FontRef => (id.startsWith('own ') ? { own: Number(id.slice(4)) } : { built: id })

/** A file that can't be used, and why. */
export interface BadFont {
  file: string
  why: string
}

export interface FontsProps {
  look: WholeLook
  onLook: (look: WholeLook) => void
  own: readonly OwnFont[]
  onAddFont: (files: readonly File[]) => void
  /** A font is on its way. */
  isAdding: boolean
  /** The files that the core couldn't use. */
  refused: readonly BadFont[]
  /** Takes the font of each part away, so that all go with the whole app. */
  onOneFont: () => void
  onName?: ((id: number, name: string) => void) | undefined
  onTrash?: ((font: OwnFont) => void) | undefined
  isSmall: boolean
  off?: string | undefined
}

/** A font for the whole app, and another one for each part that is to have its own. */
export function Fonts({ look, onLook, own, onAddFont, isAdding, refused, onOneFont, onName, onTrash, isSmall, off }: FontsProps) {
  const [job, setJob] = useState<Job>('app')
  const [isOpen, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement | null>(null)
  const adding = useAdding(onAddFont, refused)
  const choose = (to: Job, id: string) => {
    const others = Object.fromEntries(Object.entries(look.fonts).filter(([one]) => one !== to))
    const usual = to === 'code' ? codeFonts[0].id : to === 'app' ? fonts[0].id : SAME
    onLook({ ...look, fonts: id === usual ? others : { ...others, [to]: refOf(id) } })
  }
  const chosenFor = (one: Job): string => {
    const ref = look.fonts[one]
    // One that is in the trash is the usual one, as the page shows it. So is a font for code that the whole app is to have.
    const isThere = ref && stackOf(ref, own, '') !== undefined && !(one === 'app' && codeFonts.some(({ id }) => id === idOf(ref)))
    return isThere ? idOf(ref) : one === 'code' ? codeFonts[0].id : one === 'app' ? fonts[0].id : SAME
  }
  const choicesFor = (one: Job): Choice[] => {
    const offered = offeredFor(one)
    if (offered.some(({ id }) => id === chosenFor(one))) return offered
    // A look from somewhere else can have a font here that isn't offered for this part. The page shows it, so it stands here too.
    return [...offered, ...[...fonts, ...codeFonts].filter(({ id }) => id === chosenFor(one)).map(({ id, name }) => ({ id, name, family: `var(--stack-${id})`, isAfter: true }))]
  }
  const offeredFor = (one: Job): Choice[] => [
    ...(one === 'app' || one === 'code' ? [] : [{ id: SAME, name: 'Same as the whole app' }]),
    ...(one === 'code' ? codeFonts : fonts.filter(({ id }) => id !== 'mac')).map(({ id, name }) => ({ id, name, family: `var(--stack-${id})` })),
    ...(one === 'app' ? fonts.filter(({ id }) => id === 'mac').map(({ id, name }) => ({ id, name, family: 'var(--stack-mac)', isAfter: true })) : []),
    ...own.map((font) => ({ id: idOf({ own: font.id }), name: font.name, family: stackOf({ own: font.id }, own, 'var(--font-app)') ?? '', isMine: true, isAfter: true })),
  ]
  const listFor = (one: Job, close?: () => void) => (
    <FontList
      ref={list}
      title={`Font for ${forJob[one]}`}
      choices={choicesFor(one)}
      value={chosenFor(one)}
      off={off}
      autoFocus={close !== undefined}
      onChange={(id) => {
        choose(one, id)
        close?.()
      }}
      onLeave={() => button.current?.focus()}
    />
  )
  const opener = (one: Job) => {
    const its = choicesFor(one).find(({ id }) => id === chosenFor(one))
    return (
      <Opener
        label={`Font for ${forJob[one]}: ${its?.name ?? ''}`}
        state={isSmall ? { 'aria-expanded': one === job && isOpen } : { 'aria-current': one === job || undefined }}
        off={off}
        onPress={(at) => {
          button.current = at
          setJob(one)
          if (isSmall) setOpen(true)
          // The list is beside it. The keys go on there.
          else requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus())
        }}
      >
        <span style={its?.family === undefined ? undefined : { fontFamily: its.family }} data-same={chosenFor(one) === SAME || undefined}>
          <Words>{its?.name ?? ''}</Words>
        </span>
      </Opener>
    )
  }
  const isChanged = parts.some(({ job: one }) => look.fonts[one] !== undefined)
  const add = (words: string, icon: 'plus' | undefined, isQuiet = false) => (
    <AddFont words={words} icon={icon} isQuiet={isQuiet} isAdding={isAdding} off={off} onFiles={adding.take} />
  )
  const whole = useRef<HTMLDivElement>(null)
  const bad = adding.bad.length > 0 && <Bad key={adding.bad.map(({ file }) => file).join(' ')} files={adding.bad} again={add(adding.bad.length > 1 ? 'Choose other files…' : 'Choose another file…', undefined)} />
  return (
    <div className="looks-fonts">
      <div className="looks-fonts-main">
        <div ref={whole} data-setting="font" className="looks-whole-app">
          <span className="looks-aa" aria-hidden="true">Aa</span>
          <span>
            <strong>Whole app</strong>
            <span className="looks-quiet">{chosenFor('app') === fonts[0].id ? 'Made to be easy to read: 0 and O, 1 and l look different.' : 'All that has no font of its own below.'}</span>
          </span>
          {opener('app')}
        </div>
        <h2>Different in some parts</h2>
        <p className="looks-quiet">Leave a part alone, and it goes with the whole app.</p>
        <ul className="looks-parts" aria-label="Different in some parts">
          {parts.map(({ job: one, name, words }) => (
            <li key={one}>
              <strong>{name}</strong>
              <span className="looks-part-words" data-job={one}>{words}</span>
              {opener(one)}
            </li>
          ))}
        </ul>
        <div className="looks-fonts-foot">
          <Button
            look="quiet"
            icon="undo"
            isDisabled={!isChanged}
            off={off}
            onPress={() => {
              // It turns itself off. The one font that is left is chosen up there.
              whole.current?.querySelector('button')?.focus()
              onOneFont()
            }}
          >
            One font everywhere
          </Button>
          {isSmall && add('Add a font file…', 'plus', true)}
        </div>
        {isSmall && bad}
        {own.length > 0 && onName && onTrash && <Mine own={own} onName={onName} onTrash={onTrash} off={off} />}
      </div>
      {isSmall ? (
        <Popup label={`Font for ${forJob[job]}`} anchor={button} isOpen={isOpen} onOpenChange={setOpen} side="bottom end" width={300} returnTo={() => button.current}>
          {(close) => listFor(job, close)}
        </Popup>
      ) : (
        <div className="looks-fonts-side">
          <div className="pop looks-list-here">{listFor(job)}</div>
          {job === 'code' ? (
            <CodeSample />
          ) : (
            <>
              {bad || (
                <Drop isDisabled={off !== undefined || isAdding} onFiles={adding.take}>
                  {add('Add a font file…', 'plus')}
                </Drop>
              )}
              {bad ? <p className="looks-quiet looks-small">Only add fonts you may use.{!adding.someWent && ' Nothing has changed.'}</p> : <Together />}
            </>
          )}
        </div>
      )}
      <p role="status" className="unseen">{isAdding ? 'The font is being added' : ''}</p>
    </div>
  )
}

const UNREAD = 'Nonlinear couldn’t read this file. Download the font again.'

/** What came in at once. Some of it can be known as bad already, before anybody looks at it. */
type Given = File | BadFont | Promise<File | BadFont>
type Takes = (all: readonly Given[]) => void

async function lookAt(given: Given): Promise<File | BadFont> {
  const one = await given
  if (!(one instanceof File)) return one
  try {
    const why = problemOf(one.name, new Uint8Array(await one.slice(0, 4).arrayBuffer()))
    return why === null ? one : { file: one.name, why }
  } catch {
    return { file: one.name, why: UNREAD }
  }
}

/** What came in as fonts: looked at here first, so that the answer is there at once. All good ones
    go out together, because Regular, Bold and Italic are one font. The others are named. */
function useAdding(onAddFont: FontsProps['onAddFont'], refused: FontsProps['refused']) {
  /** `sent`: how many went on to the core. */
  const [here, setHere] = useState<{ bad: readonly BadFont[]; sent: number }>({ bad: [], sent: 0 })
  /** How often something came in. */
  const times = useRef(0)
  /** The no of the core that somebody has gone on from. */
  const [over, setOver] = useState<FontsProps['refused'] | null>(null)
  const take: Takes = (all) => {
    if (all.length === 0) return
    setOver(refused)
    const mine = ++times.current
    /** Reading takes a while. What was looked at for longer than what came after it is said beside that. */
    const say = (bad: readonly BadFont[], sent: number) => {
      setHere((now) => (mine === times.current ? { bad, sent } : { bad: [...now.bad, ...bad], sent: now.sent + sent }))
    }
    Promise.all(all.map(lookAt)).then((looked) => {
      const good = looked.filter((one) => one instanceof File)
      say(looked.flatMap((one) => (one instanceof File ? [] : [one])), good.length)
      if (good.length > 0) onAddFont(good)
    }).catch(() => {
      say([{ file: 'What you chose', why: UNREAD }], 0)
    })
  }
  const no = refused === over ? [] : refused
  return { bad: [...here.bad, ...no], someWent: here.sent > no.length, take }
}

interface Choice {
  id: string
  name: string
  family?: string
  isMine?: boolean
  /** It stands below the line. */
  isAfter?: boolean
}

interface FontListProps {
  ref: Ref<HTMLDivElement>
  title: string
  choices: readonly Choice[]
  value: string
  onChange: (id: string) => void
  /** Esc. */
  onLeave: () => void
  autoFocus: boolean
  off: string | undefined
}

/** The fonts to choose from, each in its own letters. */
function FontList({ ref, title, choices, value, onChange, onLeave, autoFocus, off }: FontListProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const firstAfter = choices.find(({ isAfter }) => isAfter)?.id
  return (
    <div
      ref={ref}
      className="looks-font-list"
      {...whileOff}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !autoFocus) onLeave()
      }}
    >
      <p className="pop-head" aria-hidden="true"><Words>{title}</Words></p>
      <ListBox
        aria-label={title}
        aria-describedby={describedBy}
        className="pop-lines"
        items={choices}
        dependencies={[firstAfter]}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[value]}
        autoFocus={autoFocus}
        escapeKeyBehavior="none"
        onSelectionChange={(keys) => {
          const [now] = keys === 'all' ? [] : [...keys]
          if (now !== undefined && !isOff) onChange(String(now))
        }}
        // Its types don't know it: see `lettersAreShortcuts`.
        {...(lettersAreShortcuts as object)}
      >
        {({ id, name, family, isMine }) => (
          <ListBoxItem id={id} textValue={name} className="pop-line looks-font" data-first={id === firstAfter || undefined}>
            {({ isSelected }) => (
              <>
                <span className="looks-tick">{isSelected && <Chosen />}</span>
                <span className="pop-words" style={family === undefined ? undefined : { fontFamily: family }}><Words>{name}</Words></span>
                {isMine && <span className="pop-right">yours</span>}
              </>
            )}
          </ListBoxItem>
        )}
      </ListBox>
      {why}
    </div>
  )
}

interface OpenerProps {
  label: string
  /** It opens a list, or it says which part the list beside it is about. */
  state: { 'aria-expanded': boolean } | { 'aria-current': true | undefined }
  onPress: (at: HTMLButtonElement) => void
  off: string | undefined
  children: ReactNode
}

function Opener({ label, state, onPress, off, children }: OpenerProps) {
  const at = useRef<HTMLButtonElement>(null)
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <>
      <Pressed
        ref={at}
        {...whileOff}
        className="looks-opener"
        aria-label={label}
        {...state}
        isPending={isOff}
        {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
        onPress={() => {
          if (at.current) onPress(at.current)
        }}
      >
        {children}
        <span className="looks-caret"><Icon name="chevron" size={14} /></span>
      </Pressed>
      {why}
    </>
  )
}

function AddFont({ words, icon, isQuiet, isAdding, off, onFiles }: { words: string; icon: 'plus' | undefined; isQuiet: boolean; isAdding: boolean; off: string | undefined; onFiles: Takes }) {
  return (
    <FileTrigger
      acceptedFileTypes={['.ttf', '.otf']}
      allowsMultiple
      onSelect={(files) => {
        onFiles([...(files ?? [])])
      }}
    >
      <Button look={isQuiet ? 'quiet' : 'secondary'} isPending={isAdding} off={off} {...(icon && { icon })}>{words}</Button>
    </FileTrigger>
  )
}

function Drop({ isDisabled, onFiles, children }: { isDisabled: boolean; onFiles: Takes; children: ReactNode }) {
  return (
    <DropZone
      aria-label="Drop a font file here"
      className="looks-drop"
      isDisabled={isDisabled}
      getDropOperation={(types) => (types.has('text/plain') ? 'cancel' : 'copy')}
      onDrop={({ items }) => {
        onFiles(items.flatMap((one): Given[] => {
          if (one.kind === 'directory') return [{ file: one.name, why: 'It is a folder. Drop the files that are in it.' }]
          return one.kind === 'file' ? [one.getFile().catch(() => ({ file: one.name, why: UNREAD }))] : []
        }))
      }}
    >
      <Icon name="file" size={26} color="mut" />
      <strong>Drop a font file here</strong>
      <span className="looks-quiet">TTF or OTF. Kept with your other files.</span>
      {children}
      <span className="looks-quiet looks-small">Only add fonts you may use.</span>
    </DropZone>
  )
}

/** Files that are no fonts for this, each with its reason. The button chooses others. */
function Bad({ files, again }: { files: readonly BadFont[]; again: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>()
  return (
    <div ref={box} className="looks-bad-font" role="alert">
      <StatusMark kind="stuck" size={20} silent />
      <div>
        {files.map(({ file, why }, i) => (
          <Fragment key={i}>
            <strong><Words>{file}</Words> can’t be used</strong>
            <p><Words>{why}</Words></p>
          </Fragment>
        ))}
        {again}
      </div>
    </div>
  )
}

/** The fonts that somebody added, to call one something else or to put it in the trash. */
function Mine({ own, onName, onTrash, off }: Required<Pick<FontsProps, 'own'>> & { onName: (id: number, name: string) => void; onTrash: (font: OwnFont) => void; off: string | undefined }) {
  const [renames, setRenames] = useState<number | null>(null)
  const list = useNextLine()
  const box = useRef<HTMLUListElement | null>(null)
  const lineOf = (id: number) => {
    const line = box.current?.querySelector<HTMLElement>(`[data-key="${String(id)}"]`)
    if (line && !line.hasAttribute('tabindex')) line.tabIndex = -1
    return line
  }
  // The field had the focus, and goes.
  const isNamed = (id: number) => {
    setRenames(null)
    lineOf(id)?.focus()
  }
  return (
    <section aria-label="Your fonts" className="looks-mine">
      <h2>Your fonts</h2>
      <ul ref={(at) => { box.current = at; list(at) }} className="looks-parts" aria-label="Your fonts">
        {own.map((font) => (
          <li key={font.id} data-key={font.id}>
            {renames === font.id ? (
              <Rename
                name={font.name}
                taken={[]}
                what="A font"
                off={off}
                onName={(to) => {
                  onName(font.id, to)
                  isNamed(font.id)
                }}
                onClose={() => { isNamed(font.id) }}
              />
            ) : (
              <>
                <strong style={{ fontFamily: stackOf({ own: font.id }, own, 'var(--font-app)') }}><Words>{font.name}</Words></strong>
                <Menu label={font.name} width={214} returnTo={() => lineOf(font.id)} button={<IconButton icon="more" iconSize={18} size={32} label={`More about ${font.name}`} off={off} />}>
                  <MenuItem icon="write" onAction={() => { setRenames(font.id) }}>Rename…</MenuItem>
                  <MenuItem icon="trash" onAction={() => { onTrash(font) }}>Move to Trash</MenuItem>
                </Menu>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

const code = ['fn claim(issue, agent) {', '  if issue.free {', '    issue.owner = agent', '  }', '}']
function CodeSample() {
  return (
    <>
      <p className="looks-quiet looks-why">In these two every letter is equally wide, so lines of code stand straight below each other.</p>
      <div className="looks-sample">
        <p className="looks-quiet looks-small">Code looks like this</p>
        <pre>
          {code.join('\n')}
          {'\n'}
          <span className="looks-quiet">{'// 0 O and 1 l I look different'}</span>
        </pre>
      </div>
    </>
  )
}

const likeButton: CSSProperties = { alignSelf: 'flex-start' }
function Together() {
  return (
    <div className="looks-sample">
      <p className="looks-quiet looks-small">Together it looks like this</p>
      <h3>How claims work</h3>
      <p className="looks-sample-docs">An agent that goes quiet for 30 minutes gives its issue back, so nothing stays stuck with someone who has left.</p>
      <span className="button button-primary button-medium" style={likeButton}>Start with a brief</span>
    </div>
  )
}
