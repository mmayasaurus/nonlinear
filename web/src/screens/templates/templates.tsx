import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { LabelDot, labelName, priorities, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useLines } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Ask as Confirm } from '../../parts/popup.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useAsSeen } from '../issue/as-seen.ts'
import { pickedLabels } from '../issues/edits.ts'
import { OWNER } from '../issues/words.tsx'
import { useStaysOpen } from '../panes/panes.tsx'
import { useSendingTold } from '../panes/sending.tsx'
import type { FromStore } from '../panes/store.ts'
import { useKept, useSaid } from '../team/kept.ts'
import { TeamStep, type TeamStepProps } from '../team/step.tsx'
import type { StepWriting } from '../team/written.tsx'
import { InPlace, WithHoles } from './in-place.tsx'
import { saveTemplateInTurn } from './in-turn.ts'
import type { Ask, DefaultFor, IssueShape, ProjectShape, TemplateView } from './made-of.ts'
import { besideName, forWhom, linesOf, partsOf, usedSays } from './words.ts'
import './templates.css'
import { isOfTeam } from '../issues/of-team.ts'

/** A shared draft uses "all" in place of the team number, even before its first save. */
export interface TemplatesProps extends Pick<TeamStepProps, 'tabs'>, Pick<FromStore, 'useDrafts' | 'useAllDrafts' | 'write'> {
  resumeNew?: boolean
  scope?: ReactNode
  shared?: boolean
  team: TeamView
  known: Pick<Basics, 'projects' | 'labels' | 'crew'>
  types: readonly string[]
  /** The steps of the team's scale. With none it has no estimates, and nothing shows of them. */
  estimates: readonly { value: number; name: string }[]
  templates: readonly TemplateView[]
  /** The number of the one that is open. `null`: the first one. */
  open: number | null
  onOpen: (template: number | null) => void
  /** Each of these gives a promise. It is kept once the server has it, and breaks with the
      server's sentence if that says no. `seen` is the template as it was before this change, so
      that nothing is written over that came meanwhile. */
  onSave: (template: TemplateView, seen: TemplateView, replace?: readonly TemplateView[]) => Promise<unknown>
  /** Makes an empty one for issues, and gives its number. */
  onNew: (name: string) => Promise<number>
  /** Into the trash, from where it can come back. */
  onTrash: (template: number) => Promise<unknown>
  /** Why nothing can be changed now. */
  off?: string | undefined
}

type Kind = 'issue' | 'form' | 'project'
const kinds: Record<Kind, { head: string; icon: IconName }> = {
  issue: { head: 'Issues', icon: 'mine' }, form: { head: 'Forms', icon: 'todo' }, project: { head: 'Projects', icon: 'folder' },
}
const kindOf = ({ body }: TemplateView): Kind => ('issue' in body ? 'issue' : 'form' in body ? 'form' : 'project')

const aboutTemplate = ({ team, shared }: Pick<TemplatesProps, 'team' | 'shared'>, template: number | 'new' | '') => `template-${shared ? 'all' : String(team.id)}-${String(template)}`

/** Where something was written, by the name of its draft. */
const places: Record<string, string> = {
  Title: 'the title of', Text: 'the text of', 'Done means': '“Done means” of', 'Sub-issues': 'the sub-issues of', Name: 'a new name for',
}

/** What was begun in the templates of this team, each by what it is about and its name. */
function useBegun(props: TemplatesProps) {
  const { templates, useAllDrafts, write } = props
  const about = aboutTemplate(props, '')
  const mine = useAllDrafts().filter((one) => one.about.startsWith(about) && Object.hasOwn(places, one.name))
  const of = (key: string) => JSON.parse(key) as [string, string]
  return useKept({
    drafts: Object.fromEntries(mine.map((one) => [keyOf(one.about, one.name), { from: one.from, text: one.text }])),
    write: (key, text, from) => {
      write(...of(key), text, from)
    },
    throwAway: (key) => {
      write(...of(key), null)
    },
    gone: (key) => {
      const [its, name] = of(key)
      return its === aboutTemplate(props, 'new') || templates.some(({ id }) => aboutTemplate(props, id) === its) ? null : `${places[name] ?? ''} a template that’s no longer available`
    },
  })
}
const keyOf = (about: string, name: string) => JSON.stringify([about, name])

/** The drafts of one template. */
function useStepWriting(props: Pick<TemplatesProps, 'team' | 'shared' | 'useDrafts' | 'write'>, template: number | 'new'): StepWriting {
  const { useDrafts, write } = props
  const about = aboutTemplate(props, template)
  return {
    ...useDrafts(about),
    writeOver: (name, text, was) => {
      write(about, name, text, was)
    },
  }
}

/** What issues, forms and projects of a team begin with. */
export function Templates(props: TemplatesProps) {
  const { team, tabs, templates, open, onOpen, onTrash, off } = props
  const list = useRef<HTMLElement>(null)
  const { send, stateOf } = useSendingTold()
  const ordered = sorted(templates)
  const [first] = ordered
  const named = ordered.map(({ id }) => String(id)).join('\n')
  const shownLines = useMemo(() => [{ id: 'templates', keys: named === '' ? [] : named.split('\n') }], [named])
  /** Templates put in the trash in this window, until they leave the list. */
  const ownTrash = useRef(new Set<string>())
  useLines({ around: list, shown: shownLines, isOwn: (its) => ownTrash.current.has(its) })
  useLayoutEffect(() => {
    const current = new Set(named === '' ? [] : named.split('\n'))
    for (const its of ownTrash.current) {
      if (!current.has(its)) ownTrash.current.delete(its)
    }
  }, [named])
  // One that somebody else takes away leaves its place empty. Somebody may be writing in it.
  const isOpen = useStaysOpen(open === null ? null : String(open), first && String(first.id))
  const shown = templates.find(({ id }) => String(id) === isOpen)
  /** The one that goes to the trash here. */
  const [thrown, setThrown] = useState<number | null>(null)
  const { said, setSaid } = useSaid(shown, '', (id) => id === thrown)
  const kept = useBegun(props)
  const removedParts = useRemovedParts(props)
  /** As it is when a part of the page goes. */
  const latest = useRef(templates)
  useLayoutEffect(() => {
    latest.current = templates
  })
  /** Which template is open when an answer comes. */
  const shownNow = useRef<number | null>(null)
  useLayoutEffect(() => {
    shownNow.current = shown?.id ?? null
    return () => {
      shownNow.current = null
    }
  }, [shown?.id])
  /** One was put in the trash here, and its menu had the focus. The menu can still be fading away
      when the server answers, and then it can't give the focus back. */
  const isThrown = useRef(false)
  useEffect(() => {
    if (!isThrown.current) return
    isThrown.current = false
    if (document.activeElement === null || document.activeElement === document.body) toCurrent(list.current)?.focus()
  }, [shown?.id])
  const toList = () => toCurrent(list.current)
  return (
    <TeamStep team={team} tabs={tabs} name="Templates" width={960} said={said} kept={kept}>
      <div className="templates">
        <nav ref={list} aria-label="Templates" className="templates-list">
          {props.scope}
          {(Object.keys(kinds) as Kind[]).map((kind) => {
            const its = templates.filter((one) => kindOf(one) === kind)
            const { head, icon } = kinds[kind]
            return its.length > 0 && (
              <section key={kind} aria-labelledby={`templates-${kind}`}>
                <h3 id={`templates-${kind}`}>{head}</h3>
                {its.map((one) => (
                  <MayBeOff key={one.id} data-key={String(one.id)} className="templates-line" aria-current={one.id === shown?.id || undefined} onPress={() => { onOpen(one.id) }}>
                    <Icon name={icon} size={17} />
                    <span><Words>{one.name}</Words></span>
                    <small>{besideName(one)}</small>
                  </MayBeOff>
                ))}
              </section>
            )
          })}
          <NewTemplate {...props} />
        </nav>
        {shown ? (
          <OneTemplate
            key={shown.id}
            {...props}
            template={shown}
            problem={stateOf(`trash ${String(shown.id)}`).problem}
            returnTo={toList}
            isThere={() => latest.current.some(({ id }) => id === shown.id)}
            onDrop={(name) => {
              kept.drop(keyOf(aboutTemplate(props, shown.id), name))
            }}
            onGone={(gone) => {
              removedParts(shown.id, shown.name, gone)
            }}
            onTrash={() => {
              if (off !== undefined) return
              const { id, name } = shown
              setThrown(id)
              ownTrash.current.add(String(id))
              send(`trash ${String(id)}`, {
                no: `“${name}” wasn’t moved to Trash.`,
                isSeen: () => shownNow.current === id,
              }, async () => {
                try {
                  await onTrash(id)
                } catch (why) {
                  ownTrash.current.delete(String(id))
                  setThrown((now) => (now === id ? null : now))
                  throw why
                }
              }, () => {
                if (shownNow.current === id) {
                  isThrown.current = true
                  onOpen(sorted(latest.current).find((one) => one.id !== id)?.id ?? null)
                }
                setSaid(`“${name}” was moved to Trash.`)
              })
            }}
          />
        ) : (
          templates.length > 0 && <article className="template">
            <Empty title="This item is no longer available.">Select another item in the sidebar.</Empty>
          </article>
        )}
      </div>
    </TeamStep>
  )
}

/** Where the focus goes in the list: to the one that is open, or else to the first. */
const toCurrent = (list: HTMLElement | null) => list?.querySelector<HTMLElement>('[aria-current]') ?? list?.querySelector<HTMLElement>('button')

const order: readonly Kind[] = ['issue', 'form', 'project']
/** As they stand in the list. */
const sorted = (templates: readonly TemplateView[]) => templates.toSorted((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b)))

/** A sub-issue that no line was left for, and where it stood. */
interface GonePart {
  part: IssueShape
  at: number
}

/** What sub-issues went while the one Undo message is showing, and what takes that message away. */
interface Removed {
  batches: readonly { id: number; name: string; gone: readonly GonePart[] }[]
  close?: () => void
}

/** Shows one protected Undo message for removed sub-issues, and puts them all back in their places
    when Undo is pressed. Successive removals while the message is up become one message. */
function useRemovedParts(props: TemplatesProps) {
  const now = useRef(props)
  useLayoutEffect(() => {
    now.current = props
  })
  const removed = useRef<Removed>({ batches: [] })
  useEffect(() => {
    const last = removed
    return () => {
      last.current.close?.()
    }
  }, [])
  /** `why` they didn't come back, if somebody has tried that. */
  function offer(batches: Removed['batches'], why?: string) {
    const { close } = removed.current
    const mine: Removed = { batches }
    // Before the old message goes, which would begin anew otherwise.
    removed.current = mine
    close?.()
    const all = batches.flatMap((one) => one.gone)
    const names = `${all.length === 1 ? 'sub-issue' : 'sub-issues'} ${listed(all.map(({ part }) => `“${part.title}”`))}`
    const from = new Set(batches.map((one) => one.id)).size === 1 ? ` from “${batches.at(-1)?.name ?? ''}”` : ''
    mine.close = toast({
      ...(why === undefined
        ? { text: `The ${names} ${all.length === 1 ? 'is' : 'are'} gone${from}` }
        : { text: `Couldn’t restore the ${names}.`, note: why, wrong: true, stays: true }),
      action: {
        name: why === undefined ? 'Undo' : 'Try again',
        icon: 'undo',
        onPress: () => {
          putBack(batches)
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (removed.current === mine) removed.current = { batches: [] }
      },
    })
  }
  function putBack(batches: Removed['batches']) {
    // The message is gone by now, and with it the only way back. What went since then stands behind.
    const no = (these: Removed['batches'], why: string) => {
      offer([...these, ...removed.current.batches], why)
    }
    const { templates, onSave, off } = now.current
    if (off !== undefined) {
      no(batches, off)
      return
    }
    for (const id of new Set(batches.map((one) => one.id))) {
      const ofTemplate = batches.filter((one) => one.id === id)
      const its = templates.find((one) => one.id === id)
      if (!its || !('issue' in its.body)) {
        no(ofTemplate, 'This template is no longer available.')
        continue
      }
      const put: Change = (one) => {
        if (!('issue' in one.body)) return one
        const parts = [...one.body.issue.parts]
        // Undo the newest removal first, so each earlier removal's indices match again.
        for (const { gone } of ofTemplate.toReversed()) {
          for (const { part, at } of gone) parts.splice(at, 0, part)
        }
        return { ...one, body: { issue: { ...one.body.issue, parts } } }
      }
      saveTemplateInTurn(aboutTemplate(now.current, id), its, put, (one) => one, onSave).catch((why: unknown) => {
        no(ofTemplate, why instanceof Error ? why.message : String(why))
      })
    }
  }
  return (id: number, name: string, gone: readonly GonePart[]) => {
    offer([...removed.current.batches, { id, name, gone }])
  }
}

/** Asks for the name of a new one, and opens it. The name is a draft until the server has it, so
    "Cancel" and Esc only close the window. */
function NewTemplate(props: TemplatesProps) {
  const { onNew, onOpen, off } = props
  const writing = useStepWriting(props, 'new')
  const name = writing.drafts[NAME]?.text ?? ''
  const called = name.trim()
  const [isOpen, setOpen] = useState(!!props.resumeNew)
  const isAsked = useIsNow(isOpen)
  const isSeen = useIsNow(isOpen && called !== '')
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('new')
  const make = () => {
    if (called === '' || off !== undefined) return
    send('new', { no: `“${called}” wasn’t added.`, isSeen }, async () => {
      const id = await onNew(called)
      // Whoever closed the window looks at something else by now.
      if (isAsked()) onOpen(id)
    }, () => {
      writing.putAway(NAME, name)
      setOpen(false)
    })
  }
  const ask = (
    <NameAsk
      title="Template name"
      act="Create template"
      {...{ name, isOpen, isSending, problem, off }}
      onName={(now) => { writing.write(NAME, now) }}
      onOpenChange={setOpen}
      onDone={make}
      button={<Button look={props.templates.length ? 'quiet' : 'secondary'} icon="plus" off={off}>{called === '' || isSending ? 'New template' : <Words>{`Resume “${called}”`}</Words>}</Button>}
    />
  )
  return props.templates.length ? ask : (
    <Empty icon={kinds.issue.icon} title="No templates yet" actions={ask}>
      Use a template to include the same details each time you create an issue or project.
    </Empty>
  )
}

/** Whether something is so at the moment in which it is asked, such as when an answer comes. */
function useIsNow(isSo: boolean) {
  const now = useRef(false)
  useLayoutEffect(() => {
    now.current = isSo
    return () => {
      now.current = false
    }
  }, [isSo])
  return () => now.current
}

interface NameAskProps {
  returnTo?: () => HTMLElement | null
  title: string
  act: string
  name: string
  onName: (name: string) => void
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  /** "Cancel", if that does more than Esc. */
  onCancel?: () => void
  onDone: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}

export function NameAsk({ title, act, name, onName, onDone, onCancel, isSending, problem, off, ...hung }: NameAskProps & ({ button: ReactElement } | { anchor: RefObject<HTMLElement | null> })) {
  return (
    <FieldAsk
      {...hung}
      title={title}
      side="bottom start"
      width={340}
      answers={(close) => (
        <>
          <Button onPress={() => { close(); onCancel?.() }}>Cancel</Button>
          <Button look="primary" isDisabled={name.trim() === ''} isPending={isSending} off={off} onPress={onDone}>{act}</Button>
        </>
      )}
    >
      <Field
        label="Name"
        hideLabel
        autoFocus
        value={name}
        onChange={onName}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onDone()
          else event.continuePropagation()
        }}
      />
      <Refused what="Not saved." isKept>{name.trim() === '' ? undefined : problem}</Refused>
    </FieldAsk>
  )
}

type Change = (template: TemplateView) => TemplateView
/** The name of the draft of a new name. */
const NAME = 'Name'

interface OneTemplateProps extends Omit<TemplatesProps, 'onTrash'> {
  template: TemplateView
  /** Why it isn't in the trash. */
  problem: string | undefined
  returnTo: () => HTMLElement | null | undefined
  /** Whether the server still has it. */
  isThere: () => boolean
  onTrash: () => void
  /** Throws a draft of it away, by its name. */
  onDrop: (name: string) => void
  /** The server has it, and these sub-issues aren't in it any more. */
  onGone: (gone: readonly GonePart[]) => void
}

/** The template that is open. Where it is used it has a `key`. */
function OneTemplate({ template: given, problem, returnTo, isThere, onTrash, onDrop, onGone, ...props }: OneTemplateProps) {
  const { onSave, off } = props
  const about = aboutTemplate(props, given.id)
  const writing = useStepWriting(props, given.id)
  const { send, stateOf } = useSendingTold()
  /** What was changed here and the server doesn't have yet. It shows at once. */
  const [changes, setChanges] = useState<readonly Change[]>([])
  const template = changes.reduce((one, change) => change(one), given)
  /** Its new name is asked for. */
  const [isRenaming, setRenaming] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  const box = useGoesAway<HTMLElement>(returnTo)
  const draftsNow = useRef(writing.drafts)
  useLayoutEffect(() => {
    draftsNow.current = writing.drafts
  })
  const editingNow = useRef(new Set<string>())
  /** `seen` puts back what stood in its place when the writing began, if that was before now. */
  const save = (place: string, change: Change, then?: (from: TemplateView) => void, seen: Change = (one) => one, isSeen?: () => boolean, old?: readonly TemplateView[]) => {
    if (off !== undefined) return
    setChanges((all) => [...all, change])
    let from = given
    send(place, { no: `“${given.name}” wasn’t changed.`, ...(isSeen && { isSeen }) }, async () => {
      try {
        from = await saveTemplateInTurn(about, given, change, seen, (to, was) => onSave(to, was, old))
      } finally {
        setChanges((all) => all.filter((one) => one !== change))
      }
    }, then && (() => { then(from) }), true)
  }
  const { body, name, used, default_for: who } = template
  const defaults = useRef<HTMLDivElement>(null)
  const [replace, ask] = useState<{ to: DefaultFor; old: TemplateView[]; seen: TemplateView }>()
  const chooseDefault = (to: DefaultFor) => {
    const old = props.templates.filter((one) => one.id !== given.id && 'issue' in one.body &&
      one.default_for !== 'nobody' && to !== 'nobody' && (to === 'both' || one.default_for === 'both' || one.default_for === to))
    if (old.length) ask({ to, old, seen: given })
    else save('who', (one) => ({ ...one, default_for: to }))
  }
  const kind = kindOf(template)
  const { [NAME]: newName } = writing.drafts
  const isRenameSeen = useIsNow(isRenaming && newName !== undefined && newName.text.trim() !== '')
  const { isSending: isNaming, problem: noName } = stateOf('name')
  const isNew = newName !== undefined && newName.text.trim() !== '' && newName.text.trim() !== newName.from.trim()
  const rename = () => {
    if (!newName || (!isNew && newName.text.trim() !== '')) {
      setRenaming(false)
      return
    }
    if (!isNew || off !== undefined) return
    const { from, text } = newName
    const change: Change = (one) => ({ ...one, name: text.trim() })
    const seen: Change = (one) => ({ ...one, name: from.trim() })
    // Written on while it was sent, it goes on from the words as they were typed. The server has them without a space at the end.
    send('name', { no: `“${name}” wasn’t renamed.`, isSeen: isRenameSeen }, async () => { await saveTemplateInTurn(about, given, change, seen, onSave) }, () => {
      writing.putAway(NAME, text)
      setRenaming(false)
    })
  }
  // Somebody took the template away while its new name was asked for. What was typed stands above.
  const tellIfGone = useEffectEvent(() => {
    if (isRenaming && isNew && !isThere()) toast({ text: `“${name}” wasn’t renamed.`, note: 'The template is gone. Your draft is still above the templates.', wrong: true, stays: true })
  })
  useEffect(() => () => {
    tellIfGone()
  }, [])
  return (
    <article ref={box} className="template" aria-label={name}>
      <header>
        <h3><Words>{name}</Words></h3>
        <small>{usedSays(used)}</small>
        <Menu label={`More about “${name}”`} width={190} returnTo={returnTo} button={<IconButton ref={more} icon="more" label={`More about “${name}”`} off={off} />}>
          <MenuItem icon="write" onAction={() => { setRenaming(true) }}>{isNew ? 'Resume renaming…' : 'Rename…'}</MenuItem>
          <MenuItem icon="trash" onAction={onTrash}>Move to Trash</MenuItem>
        </Menu>
        <NameAsk
          title="Template name"
          act="Rename"
          anchor={more}
          isOpen={isRenaming}
          onOpenChange={setRenaming}
          onCancel={() => {
            // What is on its way stays until the server has it.
            if (isNaming || newName === undefined) return
            // An empty name, or the old one again, is nothing that anybody wants back.
            if (isNew) onDrop(NAME)
            else writing.putAway(NAME, newName.text)
          }}
          name={newName?.text ?? name}
          onName={(now) => { writing.writeOver(NAME, now, name) }}
          onDone={rename}
          isSending={isNaming}
          problem={newName && noName}
          off={off}
        />
      </header>
      {isNew && !isRenaming && !isNaming && (
        <Renamed returnTo={() => more.current}>
          Your draft name <Words>{`“${newName.text.trim()}”`}</Words>. <Button look="text" off={off} onPress={() => { setRenaming(true) }}>Resume renaming</Button>
        </Renamed>
      )}
      <Refused what="It wasn’t moved to Trash.">{problem}</Refused>
      {kind === 'issue' && (
        <div className="template-who" ref={defaults}>
          <div>
            <strong>Default for</strong>
            <Segments<DefaultFor>
              label="Default for"
              size="medium"
              off={off}
              choices={[{ id: 'nobody', name: 'Nobody' }, { id: 'owner', name: 'Me' }, { id: 'agents', name: 'My agents' }, { id: 'both', name: 'Both' }]}
              value={who}
              onChange={chooseDefault}
            />
          </div>
          {replace && <Confirm anchor={defaults} isOpen title={replace.old.length === 1 ? 'Replace the default template?' : 'Replace both defaults?'}
            about={replace.old.map((one) => one.name)} onClose={() => { ask(undefined) }}
            answers={<>
              <Button look="primary" off={off} onPress={() => {
                ask(undefined)
                save('who', (one) => ({ ...one, default_for: replace.to }), undefined, () => replace.seen, undefined, replace.old)
              }}>Replace</Button>
              <Button onPress={() => { ask(undefined) }}>Cancel</Button>
            </>}>
            Make <Words>{replace.seen.name}</Words> the default for {replace.to === 'owner' ? 'you' : replace.to === 'agents' ? 'your agents' : 'you and your agents'}.
          </Confirm>}
          <p>{forWhom[who]}</p>
          <Refused what="Not changed.">{stateOf('who').problem}</Refused>
        </div>
      )}
      {'issue' in body && (
        <Shape
          {...props}
          shape={body.issue}
          {...{ about, writing, stateOf, onDrop, onGone }}
          onWriting={(field, isWriting) => {
            if (isWriting) editingNow.current.add(field)
            else editingNow.current.delete(field)
          }}
          onChange={(place, change, then, seen, isDraftField) => {
            const inIssue = (does: (shape: IssueShape) => IssueShape): Change => (one) => ('issue' in one.body ? { ...one, body: { issue: does(one.body.issue) } } : one)
            const isSeen = isDraftField ? () => draftsNow.current[place] !== undefined && !editingNow.current.has(place) : undefined
            save(place, inIssue(change), then && ((from) => { if ('issue' in from.body) then(from.body.issue) }), seen && inIssue(seen), isSeen)
          }}
        />
      )}
      {'form' in body && <Questions asks={body.form.asks} />}
      {'project' in body && <Steps shape={body.project} />}
      <p className="template-foot">
        {kind === 'issue' && 'Replace the text in brackets when you create an issue. '}
        Changes here won’t affect existing {kind === 'project' ? 'projects' : 'issues'}.
      </p>
    </article>
  )
}

/** That a new name was begun. It goes when that is gone on with. */
function Renamed({ returnTo, children }: { returnTo: () => HTMLElement | null | undefined; children: ReactNode }) {
  const box = useGoesAway<HTMLParagraphElement>(returnTo)
  return <p ref={box} className="not-yet">{children}</p>
}

type InShape = (shape: IssueShape) => IssueShape

interface ShapeProps extends Pick<TemplatesProps, 'team' | 'known' | 'types' | 'estimates' | 'off' | 'scope'>, Pick<OneTemplateProps, 'onDrop' | 'onGone'> {
  shape: IssueShape
  /** What it is about, for its drafts and for the line of its saves. */
  about: string
  writing: StepWriting
  stateOf: ReturnType<typeof useSendingTold>['stateOf']
  onWriting: (place: string, isWriting: boolean) => void
  onChange: (place: string, change: InShape, then?: (from: IssueShape) => void, seen?: InShape, isDraftField?: boolean) => void
}

const HOLES = 'Fill in the [square brackets] each time you use the template.'

/** What an issue begins with, as it will look. */
function Shape({ shape, about, writing, stateOf, onWriting, onChange, onDrop, onGone, ...given }: ShapeProps) {
  const { off } = given
  const place = (label: string) => ({
    label,
    writing,
    inTurn: about,
    off,
    onDrop: () => { onDrop(label) },
    onWriting: (isWriting: boolean) => { onWriting(label, isWriting) },
    isSending: stateOf(label).isSending,
    problem: stateOf(label).problem,
  })
  const list = (text: string, lead: ReactNode) => (
    <span className="template-lines">
      {linesOf(text).map((line, i) => <span key={i}>{lead}<span><WithHoles>{line}</WithHoles></span></span>)}
    </span>
  )
  const todo = <StatusMark kind="todo" size={16} silent />
  return (
    <div className="template-shape">
      <div className="template-title">
        <InPlace {...place('Title')} text={shape.title} isLine none="Default title" hint={HOLES} onSave={(from, title, then) => { onChange('Title', (one) => ({ ...one, title }), then, (one) => ({ ...one, title: from }), true) }}>
          {(text) => <WithHoles>{text}</WithHoles>}
        </InPlace>
      </div>
      <div className="template-description">
        <InPlace {...place('Text')} text={shape.description} none="Default description" hint={HOLES} onSave={(from, description, then) => { onChange('Text', (one) => ({ ...one, description }), then, (one) => ({ ...one, description: from }), true) }}>
          {(text) => <WithHoles>{text}</WithHoles>}
        </InPlace>
      </div>
      <section>
        <h4>Done means</h4>
        <InPlace {...place('Done means')} text={shape.done_means.join('\n')} none="List the requirements for completing this issue" hint="One per line." onSave={(from, to, then) => { onChange('Done means', (one) => ({ ...one, done_means: linesOf(to) }), then, (one) => ({ ...one, done_means: linesOf(from) }), true) }}>
          {(text) => list(text, todo)}
        </InPlace>
      </section>
      {!given.scope && <section>
        <h4>Sub-issues</h4>
        <InPlace {...place('Sub-issues')} text={shape.parts.map(({ title }) => title).join('\n')} none="Add sub-issues to the template" hint="One per line." onSave={(from, to, then) => {
          onChange('Sub-issues', (one) => ({ ...one, parts: partsOf(linesOf(to), one.parts).parts }), ({ parts }) => {
            then()
            // By what the server had: a change that it refused was drawn already when this was written.
            const gone = partsOf(linesOf(to), parts).gone.map((part) => ({ part, at: parts.indexOf(part) }))
            if (gone.length > 0) onGone(gone)
          }, (one) => ({ ...one, parts: partsOf(linesOf(from), one.parts).parts }), true)
        }}>
          {(text) => list(text, todo)}
        </InPlace>
      </section>}
      <Picks {...given} shape={shape} onPick={(field, change, seen) => { onChange(`pick ${field}`, change, undefined, seen) }} />
      {Object.entries(picks).map(([field, name]) => <Refused key={field} what={`The ${name} wasn’t changed.`}>{stateOf(`pick ${field}`).problem}</Refused>)}
    </div>
  )
}

const NONE = ' none'
const NO_NUMBER = -1

/** What can be chosen of an issue, each with its name. */
const picks = { kind: 'type', priority: 'priority', labels: 'label', project: 'project', owner: 'owner', estimate: 'estimate' } as const
type Picked = keyof typeof picks

type PicksProps = Pick<ShapeProps, 'team' | 'known' | 'types' | 'estimates' | 'off' | 'shape'> & {
  /** `seen` puts back what stood there when the choices opened. */
  onPick: (field: Picked, change: InShape, seen: InShape) => void
}

function Picks({ team, known, types, estimates, off, shape, onPick }: PicksProps) {
  const { kind, priority, labels, project, owner, estimate } = shape
  const ofTeam = known.labels.filter((one) => one.team === null || one.team === team.prefix)
  // Keep unavailable labels until you remove them, even if no other label is left.
  const missing = labels.filter((name) => !ofTeam.some((one) => labelName(one) === name))
    .map((name, index) => ({ id: -1 - index, name }))
  const labelled = [...missing, ...ofTeam.filter((one) => labels.includes(labelName(one)))].map(({ id }) => id)
  const seen = {
    kind: useAsSeen(kind), priority: useAsSeen(priority), labels: useAsSeen(labels),
    project: useAsSeen(project), owner: useAsSeen(owner), estimate: useAsSeen(estimate),
  }
  const pick = <K extends keyof typeof seen>(field: K, to: IssueShape[K]) => {
    const { from } = seen[field]
    onPick(field, (one) => ({ ...one, [field]: to }), (one) => ({ ...one, [field]: from }))
  }
  const opens = (field: keyof typeof seen) => ({ off, onOpenChange: seen[field].onOpenChange })
  return (
    <div className="template-picks">
      {(kind !== null || types.length > 0) && <Picker label="Type" none="Type" icon="shape" {...opens('kind')} value={kind}
        choices={[{ id: NONE, name: 'No type' }, ...[...new Set([...(kind === null ? [] : [kind]), ...types])].map((name) => ({ id: name, name, icon: 'shape' as const }))]}
        onChange={(to) => { pick('kind', to === NONE ? null : to) }} />}
      <Picker label="Priority" none="Priority" icon={<PriorityMark level={3} size={14} silent />} {...opens('priority')} value={priorities.find((level) => level === priority && level !== 0) ?? null}
        choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
        onChange={(to) => { pick('priority', to) }} />
      {(ofTeam.length > 0 || missing.length > 0) && <Picker label="Label" none="Label" icon="tag" several search="Find a label" {...opens('labels')} value={labelled}
        choices={[...missing.map(({ id, name }) => ({ id, name: `${name} (unavailable)` })), ...ofTeam.map(({ id, name, color, group }) => ({ id, name, icon: <LabelDot color={color} />, ...(group !== null && { group }) }))]}
        onChange={(now) => {
          const picked = pickedLabels(known.labels, now, labelled)
          const to = [...missing.filter(({ id }) => picked.includes(id)).map(({ name }) => name), ...picked.flatMap((id) => ofTeam.filter((label) => label.id === id).map(labelName))]
          pick('labels', to)
          seen.labels.chose(to)
        }} />}
      {(project !== null || known.projects.some((one) => isOfTeam(one, team.prefix))) && <Picker label="Project" none="Project" icon="folder" {...opens('project')} value={project}
        choices={[{ id: NO_NUMBER, name: 'No project' }, ...known.projects.filter((one) => isOfTeam(one, team.prefix)).map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))]}
        onChange={(to) => { pick('project', to === NO_NUMBER ? null : to) }} />}
      <Picker label="Owner" none="Owner" icon="person" {...opens('owner')} value={owner}
        choices={[
          { id: NONE, name: 'No owner' }, { id: OWNER, name: 'You', icon: <Portrait name="You" owner size={18} silent /> },
          ...known.crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={18} silent /> })),
        ]}
        onChange={(to) => { pick('owner', to === NONE ? null : to) }} />
      {estimates.length > 0 && (
        <Picker label="Estimate" none="Estimate" icon="stats" {...opens('estimate')} value={estimate}
          choices={[{ id: NO_NUMBER, name: 'No estimate' }, ...estimates.map(({ value, name }) => ({ id: value, name }))]}
          onChange={(to) => { pick('estimate', to === NO_NUMBER ? null : to) }} />
      )}
    </div>
  )
}

function askSays({ kind }: Ask): string {
  if (typeof kind === 'object') return 'one_of' in kind ? `One of: ${kind.one_of.join(', ')}` : `Some of: ${kind.some_of.join(', ')}`
  return { text: 'A few words', long_text: 'A text', date: 'A day', only_text: 'Read-only text' }[kind]
}

/** What a form asks, to read. */
function Questions({ asks }: { asks: readonly Ask[] }) {
  return (
    <ol className="template-shape template-asks" aria-label="Template questions">
      {asks.map((ask) => (
        <li key={ask.name}>
          <strong><Words>{ask.name}</Words></strong>
          <span><Words>{askSays(ask)}</Words>{ask.kind !== 'only_text' && !ask.needed && ', optional'}</span>
        </li>
      ))}
    </ol>
  )
}

const holesOf = (one: IssueShape) => one.title

/** What a project begins with, to read. */
function Steps({ shape: { steps, issues } }: { shape: ProjectShape }) {
  const its = (at: number | null) => issues.filter(([, step]) => step === at)
  const lines = (at: number | null) => <ul>{its(at).map(([one], i) => <li key={i}><StatusMark kind="todo" size={16} silent /><span><WithHoles>{holesOf(one)}</WithHoles></span></li>)}</ul>
  return (
    <div className="template-shape template-steps">
      {steps.map(([name, days], at) => (
        <section key={at}>
          <h4><Words>{name}</Words>{days !== null && <small>{days === 0 ? 'On the first day' : days === 1 ? '1 day after the start' : `${String(days)} days after the start`}</small>}</h4>
          {lines(at)}
        </section>
      ))}
      {its(null).length > 0 && <section><h4>No step</h4>{lines(null)}</section>}
    </div>
  )
}
