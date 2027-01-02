import { Actions } from '../../parts/actions/actions.tsx'
import { CanvasInList } from '../../parts/actions/canvas.tsx'
import { Counted } from '../../parts/counted.tsx'
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Face, type People } from '../../parts/notes/notes.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { onlyThis } from './said.ts'
import { Sketch } from './sketch.tsx'
import './all.css'

// The canvases of a project and of an issue, each with a small picture, and a new one.

interface CanvasesProps {
  /** `undefined`: they are still being loaded. */
  canvases: readonly CanvasRow[] | undefined
  problem?: string | undefined
  /** How many open notes each has, by its number. */
  openNotes: ReadonlyMap<number, number>
  href: (id: number) => string
  people: People
  /** What is on one of them after that change. Asked for only once its picture is in sight. */
  useThings: (id: number, change: number) => readonly CanvasThing[] | undefined
  getPicture: (sha: string) => Promise<Blob>
  /** The HTML of a screen on one of them, and how the screens here look. */
  getScreen: (canvas: number, thing: number) => Promise<ScreenView>
  look: ProjectLook | null | ((canvas: CanvasRow) => ProjectLook | null)
  /** Makes one, and leads to it. */
  onAdd: (title: string) => Promise<unknown>
  off: string | undefined
}

/** "New canvas", with the question what it is about. */
export function NewCanvas({ onAdd, off, button }: Pick<CanvasesProps, 'onAdd' | 'off'> & { button: (open: () => void) => ReactElement }) {
  const [title, setTitle] = useState<string | null>(null)
  const opener = useRef<HTMLSpanElement>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const isEmpty = (title ?? '').trim() === ''
  const add = () => {
    if (title === null || isEmpty || off !== undefined) return
    send('new', async () => { await onAdd(title.trim()) }, () => { setTitle(null) })
  }
  const close = () => { if (!isSending) setTitle(null) }
  return (
    <span ref={opener}>
      {button(() => { setTitle('') })}
      {title !== null && (
        <Dialog
          title="New canvas"
          isOpen
          width={440}
          onClose={close}
          stays={isSending}
          returnTo={() => opener.current?.querySelector('button')}
          actions={
            <>
              <Button isDisabled={isSending} onPress={close}>Cancel</Button>
              <Button look="primary" isDisabled={isEmpty} isPending={isSending} off={off} onPress={add}>Create canvas</Button>
            </>
          }
        >
          <form onSubmit={(event) => { event.preventDefault(); add() }}>
            <Field label="Title" autoFocus value={title} onChange={setTitle} placeholder="What do you want to sketch?" />
          </form>
          <Problem>{problem}</Problem>
        </Dialog>
      )}
    </span>
  )
}

type Fills = Pick<CanvasesProps, 'useThings' | 'getPicture' | 'getScreen' | 'look'>
type CardProps = Pick<CanvasesProps, 'people'> & Fills & { canvas: CanvasRow; notes: number; href: string }

/** The small picture. Nothing is asked of the server before it is in sight. */
function Preview({ canvas, only = null, ...fills }: Pick<CardProps, 'canvas'> & Fills & { only?: number | null }) {
  const place = useRef<HTMLSpanElement>(null)
  const [isSeen, setSeen] = useState(false)
  useEffect(() => {
    const sees = new IntersectionObserver((all) => {
      if (!all.some(({ isIntersecting }) => isIntersecting)) return
      setSeen(true)
      sees.disconnect()
    }, { rootMargin: '200px' })
    if (place.current) sees.observe(place.current)
    return () => { sees.disconnect() }
  }, [])
  return (
    <span className="canvas-preview" ref={place}>
      {canvas.things === 0 ? <span>Nothing drawn yet</span> : isSeen && <Seen only={only} id={canvas.id} change={canvas.change} picked={canvas.picked?.thing} {...fills} look={typeof fills.look === 'function' ? fills.look(canvas) : fills.look} />}
    </span>
  )
}
function Seen({ only, id, change, picked, useThings, getScreen, ...fills }: { only: number | null; id: number; change: number; picked: number | undefined; look: ProjectLook | null } & Omit<Fills, 'look'>) {
  const now = useThings(id, change)
  // The picture before stays until the new one is there.
  const [things, setThings] = useState(now)
  if (now && now !== things) setThings(now)
  if (!things) return null
  const shown = only === null ? things : onlyThis(things, only)
  return shown.length === 0 ? <span>This part was deleted</span> : <Sketch things={shown} picked={only === null ? picked : undefined} getScreen={(thing) => getScreen(id, thing)} {...fills} />
}

const Faces = ({ who, people, size = 22 }: { who: readonly string[]; people: People; size?: number }) => who.length > 4 ? (
  <span className="canvas-faces">
    <Counted label="Canvas editors" count={who.length} preview={who.slice(0, 2).map((one) => <Face key={one} who={one} people={people} size={18} />)}>
      <ul>{who.map((one) => <li key={one} className="counted-person"><Face who={one} people={people} size={size} /><Words>{one === 'owner' ? 'You' : one}</Words></li>)}</ul>
    </Counted>
  </span>
) : (
  <span className="canvas-faces" role="img" aria-label={`Edited by ${who.map((one) => (one === 'owner' ? 'you' : one)).join(', ')}`}>
    {who.map((one) => <Face key={one} who={one} people={people} size={size} />)}
  </span>
)
const Dot = () => <span className="canvas-dot" aria-hidden="true" />
const Picked = () => <Icon name="check" size={16} color="done" />

function Card({ canvas, notes, href, people, from, ...fills }: CardProps & { from: string | undefined }) {
  const { title, things, picked, who, at } = canvas
  return (
    <li className="canvas-card" data-actions data-tab-href={href} data-key={canvas.id}>
      <Preview canvas={canvas} {...fills} />
      <div>
        <p className="canvas-card-title"><TextLink href={href}><Words>{title}</Words></TextLink><Faces who={who} people={people} /><Actions name={title}><CanvasInList canvas={canvas} /></Actions></p>
        {from !== undefined && <p className="canvas-card-from"><Words>{from}</Words></p>}
        <p className="canvas-card-says">
          <span>
            {notes > 0 ? <><Dot />{counted(notes, 'open note')}</>
              : picked ? <><Picked /><Words>{`Picked: ${picked.name}${canvas.picked_now?.changed === true ? ' · Changed since you picked it' : ''}`}</Words></>
              : things === 0 ? 'Empty' : counted(things, 'thing')}
          </span>
          <When at={at} />
        </p>
      </div>
    </li>
  )
}

/** Which canvases a list shows. */
export type Shows = 'all' | 'notes' | 'picked'

/** The page "Canvases" of a project: its own, and those of its issues. */
export function AllCanvases({ canvases, problem, openNotes, href, onAdd, off, titleOf, shows, onShows, ...of }: CanvasesProps & {
  titleOf: (issue: string) => string | undefined
  shows: Shows
  onShows: (shows: Shows) => void
}) {
  if (canvases === undefined) return <div className="canvas-all" aria-busy={problem === undefined}><Problem>{problem}</Problem></div>
  const notesOf = ({ id }: CanvasRow) => openNotes.get(id) ?? 0
  const shown = canvases
    .filter((canvas) => shows === 'all' || (shows === 'notes' ? notesOf(canvas) > 0 : canvas.picked !== null))
    .toSorted((one, other) => other.at - one.at)
  const add = (button: (open: () => void) => ReactElement) => <NewCanvas onAdd={onAdd} off={off} button={button} />
  return (
    <div className="canvas-all" data-place="canvases">
      <Problem>{problem}</Problem>
      {canvases.length === 0
        ? <div className="canvas-all-none"><Empty icon="shape" title="Sketch with your agents" actions={add((open) => <Button icon="plus" off={off} onPress={open}>New canvas</Button>)}>Sketch an idea and leave notes on the drawing. Your agents can reply and draw with you.</Empty></div>
        : (
          <>
            <div className="canvas-all-head">
              <p>Sketch ideas with your agents.</p>
              <Segments label="Show" choices={[{ id: 'all', name: 'All' }, { id: 'notes', name: 'With open notes' }, { id: 'picked', name: 'Picked' }]} value={shows} onChange={onShows} />
            </div>
            {shown.length === 0 && (
              <Empty title={shows === 'notes' ? 'No canvas has open notes' : 'No designs picked yet'} actions={<Button onPress={() => { onShows('all') }}>Show all canvases</Button>}>
                {shows === 'notes' ? 'Open a canvas to add a note.' : 'Open a canvas and pick a design in Things.'}
              </Empty>
            )}
            {shown.length > 0 && (
              <ul className="canvas-cards" aria-label="Canvases">
                {shown.map((canvas) => {
                  const issue = typeof canvas.of === 'object' && 'issue' in canvas.of ? canvas.of.issue : undefined
                  return <Card key={canvas.id} canvas={canvas} notes={notesOf(canvas)} href={href(canvas.id)} from={issue && [issue, titleOf(issue)].filter(Boolean).join(' ')} {...of} />
                })}
                {shows === 'all' && (
                  <li className="canvas-card-new">
                    {add((open) => (
                      <MayBeOff off={off} onPress={open} aria-label="New canvas. Draw or ask an agent">
                        <Icon name="plus" size={26} color="mut" />
                        <strong>New canvas</strong>
                        <span>Draw or ask an agent</span>
                      </MayBeOff>
                    ))}
                  </li>
                )}
              </ul>
            )}
          </>
        )}
    </div>
  )
}

/** One line of the page of an issue: which design it is, with a sign before it. */
const Line = ({ sign, children }: { sign: ReactNode; children: ReactNode }) => <p className="canvas-best-line"><span>{sign}</span><span>{children}</span></p>

/** One with its picture and its state. `only`: just this thing on it was linked. */
function Large({ canvas, notes, href, people, only, linkedFrom, ...of }: CardProps & { only: number | null; linkedFrom: string | undefined }) {
  const { title, picked, things, who } = canvas
  return (
    <div className="canvas-best" data-actions data-tab-href={href}>
      <Preview canvas={canvas} only={only} {...of} />
      <div>
        <h3><TextLink href={href}><Words>{title}</Words></TextLink><Actions name={title}><CanvasInList canvas={canvas} /></Actions></h3>
        {linkedFrom !== undefined && <Line sign={<Icon name="link" size={16} color="mut" />}><Words>{linkedFrom}</Words></Line>}
        {picked && (
          <Line sign={<Picked />}>
            You picked <strong><Words>{picked.name}</Words></strong>.{canvas.picked_now?.changed === true && ' It’s changed since then.'}
            {picked.why !== '' && <span className="canvas-best-why"><Words>{`“${picked.why}”`}</Words></span>}
          </Line>
        )}
        {notes > 0 && <Line sign={<Dot />}>{counted(notes, 'open note')}</Line>}
        {!picked && notes === 0 && <Line sign={<Icon name="shape" size={16} color="mut" />}>{things === 0 ? 'Empty' : counted(things, 'thing')}</Line>}
        <p className="canvas-best-foot"><Faces who={who} people={people} /><Button size="snug" href={href} label="Open the canvas">Open</Button></p>
      </div>
    </div>
  )
}

/** What the page of an issue shows of them. Of its own the one that counts most stands first, with its
    picture: the newest with a picked design, or else the newest. Those that are linked here follow, each
    with the picture of what was linked, always as it is now. */
export function CanvasesOfIssue({ issue, canvases = [], problem, openNotes, href, onAdd, off, people, ...of }: CanvasesProps & { issue: string }) {
  const newest = canvases.toSorted((one, other) => other.at - one.at)
  const isOwn = ({ of: its }: CanvasRow) => typeof its === 'object' && 'issue' in its && its.issue === issue
  const own = newest.filter(isOwn)
  const best = own.find(({ picked }) => picked !== null) ?? own[0]
  const linked = newest.filter((one) => !isOwn(one)).flatMap((canvas) => canvas.links.flatMap(({ to, thing }) => ('issue' in to && to.issue === issue ? [{ canvas, thing }] : [])))
  const notesOn = ({ id }: CanvasRow) => openNotes.get(id) ?? 0
  return (
    <section className="canvas-of-issue" aria-label="Canvases">
      <div className="canvas-of-issue-head">
        <h2>Canvases</h2>
        <NewCanvas onAdd={onAdd} off={off} button={(open) => <Button look="quiet" size="small" icon="plus" off={off} onPress={open}>New canvas</Button>} />
      </div>
      <Problem>{problem}</Problem>
      {best && <Large canvas={best} notes={notesOn(best)} href={href(best.id)} only={null} linkedFrom={undefined} {...{ people, ...of }} />}
      {linked.map(({ canvas, thing }) => (
        <Large
          key={`${String(canvas.id)} ${String(thing)}`}
          canvas={canvas}
          notes={notesOn(canvas)}
          href={href(canvas.id)}
          only={thing}
          linkedFrom={typeof canvas.of === 'object' && 'issue' in canvas.of ? `Linked from ${canvas.of.issue}` : 'Linked from its project'}
          {...{ people, ...of }}
        />
      ))}
      {own.length > 1 && (
        <ul className="canvas-rows" aria-label="More canvases">
          {own.filter((one) => one !== best).map((canvas) => {
            const open = notesOn(canvas)
            return (
              <li key={canvas.id} className="canvas-row" data-actions data-tab-href={href(canvas.id)}>
                <Icon name="shape" size={18} color="mut" />
                <span className="canvas-row-title"><TextLink href={href(canvas.id)}><Words>{canvas.title}</Words></TextLink></span>
                {open > 0 && <span className="canvas-row-notes">{counted(open, 'open note')}</span>}
                <span className="canvas-row-much">{canvas.things === 0 ? 'Empty' : counted(canvas.things, 'thing')}, <When at={canvas.at} /></span>
                <Faces who={canvas.who} people={people} size={20} />
                <Actions name={canvas.title}><CanvasInList canvas={canvas} /></Actions>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
