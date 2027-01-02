import { useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Button } from 'react-aria-components/Button'
import { Header } from 'react-aria-components/Header'
import {
  ListBox,
  ListBoxItem,
  ListBoxSection,
} from 'react-aria-components/ListBox'
import { Popover, type PopoverProps } from 'react-aria-components/Popover'
import { FieldError, Label, Select, SelectValue, Text } from 'react-aria-components/Select'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Button as Press, Lead } from './button.tsx'
import { isComposing } from './composing.ts'
import { useHanging, type ReturnTo } from './hanging.ts'
import { showMore, soFar, STEP, type MayWait } from './later.tsx'
import { Words } from './long-words.tsx'
import { Chosen, findInLongList, Nothing, Searched, type Searching } from './menu.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import { TickBox } from './tick.tsx'
import './press.ts'
import './pop.css'
import './field.css'
import './picker.css'

export interface PickerChoice<K extends string | number> extends MayWait {
  id: K
  icon?: IconName | ReactElement
  /** Smaller, below the name. If it can't be chosen now, this says why. */
  note?: string
  /** At the right, such as how many issues have it. */
  right?: ReactNode
  /** The choices of one group stand together, under this title. */
  group?: string
  isDisabled?: boolean
}

/** Its choices are all here already, so it finds them by itself. What the server has to find,
    such as an issue, belongs into a `Menu` with `onSearch`. */
interface Common<K extends string | number>
  extends CanBeOff, Omit<Searching, 'onSearch' | 'filter'> {
  /** What is chosen here. */
  label: string
  /** The label stands above. Otherwise only VoiceOver says it. */
  showLabel?: boolean
  choices: readonly PickerChoice<K>[]
  /** What it says while nothing is chosen, such as "Label". */
  none: string
  /** An icon while nothing is chosen. */
  icon?: IconName | ReactElement
  /** What stands on its button, if that is more than the name of the first choice: all of them, for
      example, where none may be hidden behind "and 1 more". */
  says?: string | undefined
  /** `pill` in a row of others, and `field` in a form. Two have no edge: `plain` in a column
      of names and values, where its words stand in line with those above and below, and
      `beside` right behind a word, as in "New issue in Nonlinear". */
  look?: 'pill' | 'field' | 'plain' | 'beside'
  /** Of a `field`: `large` stands alone, `medium` in a form with others. As for `Field`. */
  size?: 'large' | 'medium'
  /** Shows that something opens. A `field` always does. */
  caret?: boolean
  hint?: ReactNode
  error?: ReactNode
  isDisabled?: boolean
  /** So that a key can open it too. */
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  /** Where the focus goes if what had it before is gone. Without it: the page itself. */
  returnTo?: ReturnTo | undefined
  /** What opens, in pixels. A field defaults to its own width. */
  width?: number
  /** Where it opens, seen from its button. Below it, unless the lines below must stay in
      sight: then `left top`, as in a column of values at the edge of a page. */
  side?: PopoverProps['placement']
}

type PickerProps<K extends string | number> = Common<K> &
  (
    /** It never gives back `null`. For "Nobody" put a choice with an `id` of its own first. */
    | { several?: false; value: K | null; onChange: (value: K) => void }
    /** What is in the value but not among the choices stays in it, and is counted. */
    | { several: true; value: readonly K[]; onChange: (value: K[]) => void }
  )

/** While its list is closed, React Aria changes the value by itself: a letter picks the next choice
    that begins with it, and an arrow to the left or right the one beside it. Whoever presses a
    key there may mean something else, so that is off. It finds those choices with a
    `keyboardDelegate`, and this one finds none. A `Select` takes it, but only the documentation of
    `useSelect` says so: `tests/letters.spec.ts` finds out if it stops. */
const nothingWhileClosed = { keyboardDelegate: {} } as const

/** What was typed to search, and how many were asked for of those that wait. */
const nothingSought = { typed: '', asked: 0 }

const aLetter = /^[\p{L}\p{N}]$/u

/** A value that is picked from a list. Something that isn't in the list can't be typed. Closed, it
    never changes: Enter, Space, any arrow and a press open it. So does a letter, or a number that a
    choice begins with, and the list then stands at the first choice that begins with it, or has
    searched for it. */
export function Picker<K extends string | number>(props: PickerProps<K>) {
  const { label, showLabel = false, choices, none, icon, says, look = 'pill' } = props
  const { size = 'large', hint, error, isDisabled, isOpen, onOpenChange, returnTo, width = 230, side = 'bottom start' } = props
  const button = useRef<HTMLButtonElement>(null)
  /** The letters that opened it, until its list has them. */
  const typed = useRef('')
  const { isOff, whileOff, describedBy, why } = useOff(props.off)
  // The button itself has to tell. While its list is open, React Aria counts the picker as
  // focused, and says nothing when the focus comes back.
  const { onFocus, onBlur, ...whilePointed } = whileOff
  const { open, pop } = useHanging({
    on: () => button.current,
    isOpen,
    onOpenChange,
    isOff,
    returnTo,
  })
  const ids: readonly K[] = props.several ? props.value : props.value === null ? [] : [props.value]
  const [first] = choices.filter(({ id }) => ids.includes(id))
  // In the trash, of another team, or not loaded yet. Nobody here took it off.
  const unlisted = ids.filter((it) => !choices.some(({ id }) => id === it))

  const words = () => {
    if (says !== undefined) return says
    if (first) return ids.length > 1 ? `${first.name} and ${String(ids.length - 1)} more` : first.name
    if (ids.length === 0) return none
    return props.several ? `${String(ids.length)} not in the list` : 'Not in the list'
  }

  const pick = (keys: readonly unknown[]) => {
    if (isOff) return
    const now = choices.map(({ id }) => id).filter((id) => keys.includes(id))
    if (props.several) props.onChange([...unlisted, ...now])
    else if (now[0] !== undefined) props.onChange(now[0])
  }
  // Keep the field and its text while another window changes the choices.
  const [opened, setOpened] = useState<{ automatic: string | undefined; search: string | undefined }>()
  const automatic = opened?.automatic ?? findInLongList(choices.length)
  const search = opened?.search ?? props.search
  if (open.isOpen && (automatic !== opened?.automatic || search !== opened?.search)) setOpened({ automatic, search })
  if (!open.isOpen && opened) setOpened(undefined)
  const [sought, setSought] = useState(nothingSought)
  if (!open.isOpen && sought !== nothingSought) setSought(nothingSought)
  const { shown, left, ask } = soFar(choices, sought.typed, sought.asked, ({ id }) => ids.includes(id))
  const list = (
    <ListBox
      className="pop-lines"
      renderEmptyState={() => <Nothing many={!!automatic}>{props.nothing}</Nothing>}
    >
      {groups(shown).map(({ title, members }) => {
        const lines = members.map((choice) => (
          <Line key={choice.id} choice={choice} several={props.several ?? false} many={!!automatic} />
        ))
        if (title === undefined) return lines
        return (
          <ListBoxSection key={title} id={`group ${title}`}>
            <Header className="pop-title"><Words>{title}</Words></Header>
            {lines}
          </ListBoxSection>
        )
      })}
    </ListBox>
  )
  return (
    <>
      <Select<object, 'single' | 'multiple'>
        {...whilePointed}
        {...nothingWhileClosed}
        className={`field picker picker-${look} picker-${size}`}
        aria-label={showLabel ? undefined : label}
        aria-describedby={describedBy}
        isDisabled={isDisabled}
        isInvalid={Boolean(error)}
        {...open}
        allowsEmptyCollection
        selectionMode={props.several ? 'multiple' : 'single'}
        value={props.several ? ids : (ids[0] ?? null)}
        onChange={(now) => {
          pick([now].flat())
        }}
      >
        {showLabel && <Label className="field-label"><AnyWords>{label}</AnyWords></Label>}
        <Button
          ref={button}
          isPending={isOff}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={(event) => {
            // Every other key is also for the card or the page that the button stands in. React
            // Aria opens it with the other two arrows, Enter and Space.
            const { key, ctrlKey, metaKey, altKey, shiftKey } = event
            const isPlain = !ctrlKey && !metaKey && !altKey
            const isAside = (key === 'ArrowLeft' || key === 'ArrowRight') && isPlain && !shiftKey
            // A number can be a key of the page, as 1 is "Take it" in Triage. It is for the list only if
            // something in there begins with it.
            const fits = !/^\p{N}$/u.test(key) || open.isOpen || choices.some(({ name }) => name.startsWith(key))
            const isLetter = aLetter.test(key) && fits && isPlain && !isComposing(event.nativeEvent)
            if ((!isAside && !isLetter) || isOff) {
              event.continuePropagation()
              return
            }
            event.preventDefault()
            // The next one can come before the list has the focus.
            if (isLetter) typed.current = open.isOpen ? typed.current + key : key
            open.onOpenChange(true)
          }}
          className="picker-button"
          data-none={ids.length > 0 ? undefined : true}
        >
          <Lead icon={first?.icon ?? icon} size={15} />
          {/* What VoiceOver reads out as the value. Our own words, not those of the lines. */}
          <SelectValue className="picker-words">
            {/* As long as nothing is chosen, some say their own name. VoiceOver has read that already. */}
            {() => (words() === label ? <span aria-hidden="true"><AnyWords>{label}</AnyWords></span> : <AnyWords>{words()}</AnyWords>)}
          </SelectValue>
          {(props.caret ?? look === 'field') && (
            <span className="picker-caret">
              <Icon name="chevron" size={look === 'field' ? 15 : 13} />
            </span>
          )}
        </Button>
        {hint && !error && (
          <Text slot="description" className="field-hint">
            <AnyWords>{hint}</AnyWords>
          </Text>
        )}
        {error && <FieldError className="field-error"><AnyWords inRow>{error}</AnyWords></FieldError>}
        <Popover
          {...pop}
          placement={side}
          offset={6}
          style={look === 'field' ? { minWidth: 'var(--trigger-width, 0px)', width: props.width } : { width }}
        >
          <Searched
            search={search ?? automatic}
            searchNote={props.searchNote}
            onSearch={choices.some(({ later }) => later) ? (typed) => { setSought((now) => ({ ...now, typed })) } : undefined}
            foot={left > 0 ? (
              <>
                {props.foot}
                {/* Without the slot it would be one more button that opens the list. */}
                <Press slot={null} look="text" again onPress={({ target }) => {
                  // It goes with the last ones, and would take the focus along.
                  if (left <= STEP) target.closest('.pop')?.querySelector('input')?.focus()
                  setSought((now) => ({ ...now, asked: ask }))
                }}>{showMore(left)}</Press>
              </>
            ) : props.foot}
          >
            {list}
          </Searched>
          <TypesOn typed={typed} />
        </Popover>
      </Select>
      {/* Not in it: React Aria draws what is in it twice, once to collect the lines. */}
      {why}
    </>
  )
}

/** Gives the list what was typed on the closed button, as if it had been typed there. */
function TypesOn({ typed }: { typed: RefObject<string> }) {
  const here = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (typed.current === '') return
    let frame = 0
    const look = () => {
      const [at, pop] = [document.activeElement, here.current?.closest('.pop')]
      // Its list or its line to search with takes the focus as soon as it is drawn.
      if (!at || pop?.contains(at) !== true) {
        frame = requestAnimationFrame(look)
        return
      }
      const letters = typed.current
      typed.current = ''
      if (at instanceof HTMLInputElement) {
        // React only hears of a value that was set past it.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(at, letters)
        at.dispatchEvent(new Event('input', { bubbles: true }))
      } else for (const key of letters) document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }
    look()
    return () => {
      cancelAnimationFrame(frame)
      typed.current = ''
    }
  }, [typed])
  return <span ref={here} hidden />
}

function Line<K extends string | number>({
  choice: { id, name, text = name, icon, note, group, right, isDisabled },
  several,
  many,
}: {
  many: boolean
  choice: PickerChoice<K>
  several: boolean
}) {
  return (
    <ListBoxItem id={id} className="pop-line" textValue={many ? [text, note, group].filter(Boolean).join(' ') : name} isDisabled={isDisabled}>
      {({ isSelected }) => (
        <>
          {several && <TickBox on={isSelected} />}
          <Lead icon={icon} />
          <span className="pop-words">
            <AnyWords>{name}</AnyWords>
            {note && <span className="pop-note"><AnyWords>{note}</AnyWords></span>}
          </span>
          {right !== undefined && <span className="pop-right"><AnyWords inRow>{right}</AnyWords></span>}
          {!several && isSelected && <Chosen />}
        </>
      )}
    </ListBoxItem>
  )
}

/** The choices by their groups, in the order in which the groups first come. */
function groups<K extends string | number>(choices: readonly PickerChoice<K>[]) {
  const found = new Map<string | undefined, PickerChoice<K>[]>()
  for (const choice of choices) {
    const members = found.get(choice.group)
    if (members) members.push(choice)
    else found.set(choice.group, [choice])
  }
  return [...found].map(([title, members]) => ({ title, members }))
}
