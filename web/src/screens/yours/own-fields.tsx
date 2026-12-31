import { use, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { LabelDot } from '../../icons/marks.tsx'
import { Day } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { inNumbers } from '../../parts/number.ts'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { called } from '../issue/happened.ts'
import { Face, type People } from '../issue/pieces.tsx'
import { isOnItsWay, sentFrom, type Writing } from '../issue/props.ts'
import { forget, SavingNote } from '../issue/saving.tsx'
import { isSame, linkWords, read, wordsOf } from './field-values.ts'
import type { Filled, OwnField, OwnValue, PickedChoices } from './made-of.ts'
import type { IssueYours } from './of-issue.ts'
import './fields.css'

/** The name of a field's place on the page, and of the draft for it. */
export const fieldPlace = (id: number) => `own ${String(id)}`

type Fields = NonNullable<IssueYours['fields']>

interface OwnFieldsProps {
  fields: Fields
  people: People
  writing: Writing
}

/** The fields that somebody added, on the page of an issue: by themselves, below what every
    issue has. */
export function OwnFields({ fields, people, writing }: OwnFieldsProps) {
  if (fields.all.length === 0) return null
  return (
    <section className="own-fields" aria-labelledby="own-fields">
      <h2 id="own-fields">Custom fields</h2>
      <dl>
        {fields.all.map((field) => (
          <OneField key={field.id} field={field} filled={fields.filled[String(field.id)]} {...{ fields, people, writing }} />
        ))}
      </dl>
    </section>
  )
}

interface OneProps extends OwnFieldsProps {
  field: OwnField
  filled: Filled | undefined
}

/** What each kind of field needs. `from` is what stood there when it was opened: somebody else can
    fill it in meanwhile, and then the change still says what was seen. */
interface KindProps {
  field: OwnField
  value: OwnValue | null
  isGoing: boolean
  onFill: (from: OwnValue | null, to: OwnValue | null, then?: () => void) => void
  onPick: (change: PickedChoices) => void
}

function OneField({ field, filled, fields, people, writing }: OneProps) {
  const place = fieldPlace(field.id)
  const value = filled?.value ?? null
  const isGoing = isOnItsWay(writing, place)
  const [isOpen, setOpen] = useState(false)
  const off = use(AllOff)
  const onFill: KindProps['onFill'] = (from, to, then = () => undefined) => {
    if (off === undefined && !isGoing && !isSame(value, to)) fields.onFill(field, from, to, then)
  }
  const onPick: KindProps['onPick'] = (change) => {
    // The list closes by itself when the server goes away. What was ticked in it isn't gone without a word.
    if (off !== undefined) toast({ text: `“${field.name}” stays as it was`, note: `What you ticked wasn’t saved. ${off}.` })
    else if (!isGoing) fields.onPick(field, change)
  }
  const kind = { field, value, isGoing, onFill, onPick }
  const words = useTyped(kind, writing, place)
  const typed = { ...kind, ...words, isOpen, onOpenChange: setOpen, nameOf: fields.nameOf }
  return (
    <div className="own-field" data-fact={place}>
      <dt>
        <Words>{field.name}</Words>
      </dt>
      <dd>
        <span className="own-value">
          {inside(kind, typed)}
          {filled && filled.by !== 'owner' && (
            <span className="own-by">
              {/* A name alone doesn't say whether it came from outside. */}
              <Face of={filled.by} people={people} size={18} plain />
              <span>by {called(filled.by)}</span>
            </span>
          )}
        </span>
        <SavingNote
          place={place}
          writing={writing}
          isWriting={isOpen}
          onGoOn={() => {
            setOpen(true)
          }}
          {...(isTyped(field) && {
            onAgain: () => {
              if (words.isAsSent) writing.onAgain(place)
              else if (!words.save()) setOpen(true)
            },
          })}
        />
      </dd>
    </div>
  )
}

function inside(kind: KindProps, typed: TypedProps): ReactNode {
  switch (kind.field.kind) {
    case 'person':
    case 'one_of':
      return <OneOf {...kind} />
    case 'some_of':
      return <SomeOf {...kind} />
    case 'yes_no':
      return <YesNo {...kind} />
    case 'date':
      return <OnDay {...kind} />
    default:
      return <Typed {...typed} />
  }
}

/** What stood there when it was opened. */
function useSeen(value: OwnValue | null) {
  const seen = useRef(value)
  return { seen, note: () => { seen.current = value } }
}

const inOrder = (field: OwnField) => field.choices.filter((one) => !one.retired).sort((a, b) => a.position - b.position)

/** One choice. The number beside it takes it. */
function OneOf({ field, value, isGoing, onFill }: KindProps) {
  const [isOpen, setOpen] = useState(false)
  const { seen, note } = useSeen(value)
  const choices = inOrder(field)
  const pick = (to: number | null) => {
    setOpen(false)
    onFill(seen.current, to)
  }
  const onKey = (event: KeyboardEvent) => {
    if (!isOpen || event.metaKey || event.ctrlKey || event.altKey) return
    const at = /^[1-9]$/.test(event.key) ? choices[Number(event.key) - 1] : undefined
    if (!at) return
    event.preventDefault()
    event.stopPropagation()
    pick(at.id)
  }
  return (
    // What is pressed in the menu comes here too, although the menu hangs on the page.
    <span onKeyDownCapture={onKey} className="own-press">
      <Menu
        label={field.name}
        side="left top"
        width={230}
        isOpen={isOpen}
        onOpenChange={(open) => {
          if (open) note()
          setOpen(open)
        }}
        head={<Words>{field.name}</Words>}
        button={
          <Button look="plain" size="small" isPending={isGoing}>
            <span className="unseen">{field.name}: </span>
            <span className={value === null ? 'own-words own-empty' : 'own-words'}>
              {value === null ? 'Pick one' : <Words>{wordsOf(field, value)}</Words>}
            </span>
          </Button>
        }
      >
        <MenuSection label={field.name} value={typeof value === 'number' ? value : null} onChange={pick}>
          {choices.map(({ id, name, color }, i) => (
            <MenuItem key={id} id={id} text={name} icon={<LabelDot color={color} />} {...(i < 9 && { right: <Keys press={[String(i + 1)]} /> })}>
              <Words>{name}</Words>
            </MenuItem>
          ))}
        </MenuSection>
        <MenuRule />
        <MenuItem icon="close" onAction={() => { pick(null) }}>Leave it empty</MenuItem>
      </Menu>
    </span>
  )
}

/** Several choices. They are saved together when the list closes, as one change. Only what somebody
    ticked or unticked is in it: what others add or take away meanwhile shows in the open list, and
    stays. */
function SomeOf({ field, value, isGoing, onPick }: KindProps) {
  const now = Array.isArray(value) ? (value as readonly number[]) : []
  /** What was pressed since the list opened, and what each is to be. */
  const [pressed, setPressed] = useState<ReadonlyMap<number, boolean> | null>(null)
  const shown = field.choices.map(({ id }) => id).filter((id) => pressed?.get(id) ?? now.includes(id))
  const press = (ids: readonly number[]) => {
    const next = new Map(pressed)
    for (const { id } of field.choices) {
      const isOn = ids.includes(id)
      // There and back again is no change, whatever others do with it meanwhile.
      if (isOn === now.includes(id)) next.delete(id)
      else next.set(id, isOn)
    }
    setPressed(next)
  }
  const send = () => {
    const changed = [...(pressed ?? [])].filter(([id, isOn]) => isOn !== now.includes(id))
    if (changed.length === 0) return
    onPick({ add: changed.filter(([, isOn]) => isOn).map(([id]) => id), remove: changed.filter(([, isOn]) => !isOn).map(([id]) => id) })
  }
  return (
    <Menu
      label={field.name}
      side="left top"
      width={230}
      isOpen={pressed !== null}
      onOpenChange={(open) => {
        if (!open) send()
        setPressed(open ? new Map() : null)
      }}
      head={<Words>{field.name}</Words>}
      button={
        <Button look="plain" size="small" isPending={isGoing}>
          <span className="unseen">{field.name}: </span>
          <span className={now.length === 0 ? 'own-words own-empty' : 'own-words'}>{now.length === 0 ? 'Pick some' : <Words>{wordsOf(field, now)}</Words>}</span>
        </Button>
      }
    >
      <MenuSection several label={field.name} value={shown} onChange={press}>
        {inOrder(field).map(({ id, name, color }) => (
          <MenuItem key={id} id={id} text={name} icon={<LabelDot color={color} />}>
            <Words>{name}</Words>
          </MenuItem>
        ))}
      </MenuSection>
    </Menu>
  )
}

/** A box that nobody ticked is the same as "no", so "no" leaves nothing behind. */
function YesNo({ field, value, isGoing, onFill }: KindProps) {
  return (
    <Tick
      label={field.name}
      hideLabel
      isSelected={value === true}
      isReadOnly={isGoing}
      onChange={(now) => {
        onFill(value, now ? true : null)
      }}
    />
  )
}

function OnDay({ field, value, isGoing, onFill }: KindProps) {
  const { seen, note } = useSeen(value)
  const on = typeof value === 'string' ? value : null
  return (
    <DayPick
      label={field.name}
      value={on}
      onOpenChange={(open) => {
        if (open) note()
      }}
      onChange={(to) => {
        onFill(seen.current, to)
      }}
      button={
        <Button look="plain" size="small" isPending={isGoing} {...(on !== null && { icon: 'calendar' })}>
          <span className="unseen">{field.name}: </span>
          <span className={on === null ? 'own-words own-empty' : 'own-words'}>{on === null ? 'No date' : <Day on={on} form="plain" />}</span>
        </Button>
      }
    />
  )
}

const isTyped = ({ kind }: OwnField) => kind === 'text' || kind === 'number' || kind === 'link'

/** What is typed in a field, and what sends it. */
function useTyped({ field, value, isGoing, onFill }: KindProps, writing: Writing, place: string) {
  const kind: 'text' | 'number' | 'link' = field.kind === 'number' || field.kind === 'link' ? field.kind : 'text'
  const shown = value === null ? '' : typeof value === 'number' ? inNumbers(value) : String(value)
  const draft = writing.drafts[place]
  const text = draft?.text ?? shown
  const [asked, setAsked] = useState<string | null>(null)
  const now = read(kind, text)
  /** Somebody else filled it in while this one was being written. */
  const isOther = draft !== undefined && draft.from !== shown && !isGoing
  const sent = sentFrom(writing, place)
  return {
    kind,
    shown,
    text,
    now,
    isOther,
    /** It is said once somebody wants to save it, and until they write on. */
    wrong: asked === text && 'wrong' in now ? now.wrong : undefined,
    /** What stands there is what was sent last. */
    isAsSent: draft === undefined || ('value' in now && sent === (now.value === null ? null : String(now.value))),
    /** Says whether it could be saved as it stands there. */
    save: (): boolean => {
      if ('wrong' in now) {
        setAsked(text)
        return false
      }
      // What was seen when the writing began. If something else stands there by now, that is said
      // here, and whoever saves all the same means it.
      onFill(isOther ? value : typedAs(kind, draft?.from ?? shown), now.value, () => {
        writing.putAway(place, text)
      })
      if (isSame(value, now.value)) forget(writing, place)
      return true
    },
    onType: (to: string) => {
      if (to === shown && draft?.from === shown) forget(writing, place)
      else writing.writeOver(place, to, shown)
    },
  }
}

interface TypedProps extends KindProps, ReturnType<typeof useTyped> {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  nameOf: Fields['nameOf']
}

const labels = { text: 'What stands there', number: 'A number', link: 'An address' } as const

/** A text, a number or a link, in a small window. What was typed stays a draft until the server
    has it. "Cancel" only closes the window. */
function Typed({ field, value, isGoing, kind, shown, text, now, isOther, wrong, save, onType, isOpen, onOpenChange, nameOf }: TypedProps) {
  const off = use(AllOff)
  const button =
    kind === 'link' && value !== null ? (
      <IconButton icon="write" label={`Change ${field.name}`} size={26} iconSize={15} isPending={isGoing} />
    ) : (
      <Button look="plain" size="small" isPending={isGoing}>
        <span className="unseen">{field.name}: </span>
        <span className={value === null ? 'own-words own-empty' : 'own-words'}>{value === null ? 'Empty' : <Words>{shown}</Words>}</span>
      </Button>
    )
  return (
    <>
      {kind === 'link' && value !== null && (
        <span className="own-link">
          <TextLink href={shown}>
            <Words>{nameOf?.(shown) ?? linkWords(shown)}</Words>
          </TextLink>
        </span>
      )}
      <FieldAsk
        title={field.name}
        side="left top"
        width={300}
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        // While Nonlinear is away it can still be written. Only saving waits.
        button={<StillWrites>{button}</StillWrites>}
        answers={(close) => (
          <>
            <Button look="primary" isDisabled={isSame(value, 'value' in now ? now.value : shown) && !('wrong' in now)} onPress={() => { if (save()) close() }}>
              Save
            </Button>
            <Button look="quiet" onPress={close}>
              Cancel
            </Button>
          </>
        )}
      >
        <EnterSaves onEnter={() => { if (off === undefined && save()) onOpenChange(false) }}>
          <Field
            label={labels[kind]}
            look="medium"
            autoFocus
            value={text}
            {...(wrong !== undefined && { error: wrong })}
            {...(isOther && wrong === undefined && { hint: <>Somebody changed it while you were writing. Now it says “{shown === '' ? 'nothing' : <Words>{shown}</Words>}”.</> })}
            onChange={onType}
          />
        </EnterSaves>
      </FieldAsk>
    </>
  )
}

const typedAs = (kind: 'text' | 'number' | 'link', text: string): OwnValue | null => {
  const its = read(kind, text)
  return 'value' in its ? its.value : text
}

/** Enter in a field of one line saves it. What was held back a moment ago doesn't. */
function EnterSaves({ onEnter, children }: { onEnter: () => void; children: ReactNode }) {
  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        onEnter()
      }}
    >
      {children}
    </div>
  )
}
