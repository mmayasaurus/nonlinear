import { use, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { isComposing } from '../../parts/composing.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { inNumbers } from '../../parts/number.ts'
import { AllOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Slider } from '../../parts/slider.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { Tuning } from '../../wire/Tuning.ts'
import type { Lines } from './tuner.ts'
import { asNumber, numberTrouble, stepOf, valueOf, type Setting } from './words.ts'
import './settings.css'

// Each setting of a model by its kind. Nothing here goes by the name of one: what the server
// lists is there, and nothing else, so a new one needs no change here.

type Value = string | number | boolean
interface OneProps {
  setting: Setting
  tuning: Tuning
  /** It changes at once, and counts from the next message on. */
  onChange: (name: string, value: Value) => void
}
type Of<K extends Setting['kind']> = Omit<OneProps, 'setting'> & { setting: Extract<Setting, { kind: K }> }

const UNSENT = 'Not saved yet. Press Enter in it to save it.'
/** So many choices stand side by side in the small window. More of them open as a list. */
const BESIDE = 3
/** And they have to be short enough for one line, all together, in letters. */
const LETTERS = 22

// ---------------------------------------------------------------- In the small window

/** One setting in the small window beside the text box. */
export function SmallSetting(props: OneProps) {
  const { setting } = props
  switch (setting.kind) {
    case 'steps':
      return <SmallSteps {...props} setting={setting} />
    case 'number':
      return <SmallNumber {...props} setting={setting} />
    case 'switch':
      return <SmallSwitch {...props} setting={setting} />
    case 'pick':
      return <SmallPick {...props} setting={setting} />
    case 'words':
      return null
  }
}

/** While a slider is dragged it goes along with the pointer. It is sent once it is let go. */
function useDragged(value: number, onEnd: (value: number) => void) {
  const [dragged, setDragged] = useState<number | null>(null)
  const [was, setWas] = useState(value)
  // The new value is here, or another one came from elsewhere.
  if (was !== value) {
    setWas(value)
    setDragged(null)
  }
  return {
    now: dragged ?? value,
    onChange: setDragged,
    onChangeEnd: (end: number) => {
      setDragged(end === value ? null : end)
      if (end !== value) onEnd(end)
    },
  }
}

/** The steps of a setting as places on a line. */
function useSteps({ setting, tuning, onChange }: Of<'steps'>) {
  const { steps, name } = setting
  const at = Math.max(0, steps.findIndex(({ value }) => value === valueOf(setting, tuning)))
  const { now, ...drag } = useDragged(at, (to) => {
    const step = steps[to]
    if (step) onChange(name, step.value)
  })
  const word = steps[now]?.label ?? ''
  return { word, slider: { ...drag, label: setting.label, value: now, says: word, from: 0, to: Math.max(1, steps.length - 1), step: 1, dots: steps.length <= 12 } }
}

function SmallSteps(props: Of<'steps'>) {
  const { steps, label } = props.setting
  const { word, slider } = useSteps(props)
  return (
    <section className="tune-one">
      <Head name={label} word={word} />
      <Slider {...slider} />
      <Ends from={steps[0]?.label ?? ''} to={steps.at(-1)?.label ?? ''} />
    </section>
  )
}

function SmallNumber({ setting, tuning, onChange }: Of<'number'>) {
  const { name, label, says, from, to } = setting
  const { now, ...drag } = useDragged(Number(valueOf(setting, tuning)), (value) => { onChange(name, value) })
  return (
    <section className="tune-one">
      <Head name={label} word={inNumbers(now)} />
      <Slider {...drag} label={label} value={now} from={from} to={to} step={stepOf(setting)} />
      <Ends from={inNumbers(from)} to={inNumbers(to)} />
      <Says>{says}</Says>
    </section>
  )
}

function SmallSwitch({ setting, tuning, onChange }: Of<'switch'>) {
  const { name, label, says } = setting
  return (
    <section className="tune-one tune-switch">
      <div>
        <h3>
          <Words>{label}</Words>
        </h3>
        <Says>{says}</Says>
      </div>
      <Switch label={label} isSelected={valueOf(setting, tuning) === true} onChange={(isOn) => { onChange(name, isOn) }}>
        {''}
      </Switch>
    </section>
  )
}

function SmallPick({ setting, tuning, onChange }: Of<'pick'>) {
  const { label, says } = setting
  return (
    <section className="tune-one">
      <div className="tune-pick">
        <h3>
          <Words>{label}</Words>
        </h3>
        <Pick setting={setting} tuning={tuning} onChange={onChange} />
      </div>
      <Says>{says}</Says>
    </section>
  )
}

function Pick({ setting, tuning, onChange }: Of<'pick'>) {
  const { name, label, choices } = setting
  const value = String(valueOf(setting, tuning))
  const all = choices.map((one) => ({ id: one.value, name: one.label }))
  const change = (to: string) => { onChange(name, to) }
  const isShort = all.length <= BESIDE && all.reduce((letters, one) => letters + one.name.length, 0) <= LETTERS
  if (isShort) return <Segments label={label} choices={all} value={value} onChange={change} />
  return <Picker label={label} none="None" look="field" size="medium" choices={all} value={value} onChange={change} />
}

function Head({ name, word }: { name: string; word: string }) {
  return (
    <div className="tune-head">
      <h3>
        <Words>{name}</Words>
      </h3>
      <span className="tune-word">
        <Words>{word}</Words>
      </span>
    </div>
  )
}

/** The words at both ends of a slider. VoiceOver hears where it stands from the slider. */
function Ends({ from, to }: { from: string; to: string }) {
  return (
    <div className="tune-ends" aria-hidden="true">
      <span><Words>{from}</Words></span>
      <span><Words>{to}</Words></span>
    </div>
  )
}

function Says({ children }: { children: string }) {
  return children === '' ? null : (
    <p className="tune-says">
      <Words>{children}</Words>
    </p>
  )
}

// ---------------------------------------------------------------- In the big one

type RowProps = OneProps & {
  numbersOnly?: boolean
  /** Keep an unfinished number when a settings dialog closes. */
  onUnfinished?: ((text: string) => void) | undefined
  /** Whether a number stands in its field that can be used, or can't, and isn't the value yet. */
  onTyping?: ((name: string, isTyping: boolean) => void) | undefined
  /** What is typed into free lines, where a change goes out at once. Without it each letter is a
      change: whoever has a button to save with keeps it anyway. */
  lines?: Lines
}

/** One setting in a line of its own: what it is, by dragging and by typing. */
export function SettingRow(props: RowProps) {
  const { setting } = props
  switch (setting.kind) {
    case 'steps':
      return <StepsRow {...props} setting={setting} />
    case 'number':
      return <NumberRow {...props} setting={setting} />
    case 'words':
      return <WordsRow {...props} setting={setting} />
    case 'switch':
      return (
        <Row name={setting.label} says={setting.says}>
          <span className="fine-end">
            <Switch label={setting.label} isSelected={valueOf(setting, props.tuning) === true} onChange={(isOn) => { props.onChange(setting.name, isOn) }}>
              {''}
            </Switch>
          </span>
        </Row>
      )
    case 'pick':
      return (
        <Row name={setting.label} says={setting.says}>
          <div className="fine-wide">
            <Pick {...props} setting={setting} />
          </div>
        </Row>
      )
  }
}

function Row({ name, says, children }: { name: string; says: string; children: ReactNode }) {
  return (
    <li className="fine-row">
      <div className="fine-name">
        <strong>
          <Words>{name}</Words>
        </strong>
        {says !== '' && (
          <span>
            <Words>{says}</Words>
          </span>
        )}
      </div>
      <div className="fine-value">{children}</div>
    </li>
  )
}

function StepsRow(props: Of<'steps'>) {
  const { word, slider } = useSteps(props)
  return (
    <Row name={props.setting.label} says="">
      <Slider {...slider} />
      <span className="fine-word">
        <Words>{word}</Words>
      </span>
    </Row>
  )
}

function NumberRow({ setting, tuning, onChange, onTyping, numbersOnly, onUnfinished }: Of<'number'> & Pick<RowProps, 'onTyping' | 'numbersOnly' | 'onUnfinished'>) {
  const { name, label, says, from, to } = setting
  const { now, ...drag } = useDragged(Number(valueOf(setting, tuning)), (value) => { onChange(name, value) })
  /** What is typed and isn't a value yet. */
  const unfinished = onUnfinished && typeof tuning[name] === 'string' ? tuning[name] : null
  const [typed, setTyped] = useState<string | null>(unfinished)
  /** What stood there when the typing began. By now the old value can show again for a moment. */
  const [began, setBegan] = useState(now)
  const trouble = typed === null ? undefined : numberTrouble(typed, setting)
  const [isTold, setTold] = useState(unfinished !== null)
  const isTyping = typed !== null && asNumber(typed) !== now
  const tell = useEffectEvent((is: boolean) => onTyping?.(name, is))
  useEffect(() => {
    if (!isTyping) return
    tell(true)
    return () => { tell(false) }
  }, [isTyping])
  // A field takes letters while Nonlinear is away. They stay in it, and go when it is taken then.
  const isOff = use(AllOff) !== undefined
  const [isIn, setIn] = useState(false)
  const take = () => {
    if (typed === null || isOff) return
    if (trouble !== undefined) {
      onUnfinished?.(typed)
      setTold(true)
      return
    }
    const number = asNumber(typed)
    setTyped(null)
    setTold(false)
    if (number !== undefined && (unfinished !== null || number !== now || number !== began)) onChange(name, number)
  }
  return (
    <Row name={label} says={says}>
      {!numbersOnly && <Slider
        {...drag}
        onChange={(value) => {
          setTyped(null)
          setTold(false)
          drag.onChange(value)
        }}
        label={label}
        value={now}
        from={from}
        to={to}
        step={stepOf(setting)}
      />}
      <div className={numbersOnly ? "fine-wide" : "fine-number"}>
        <Field
          label={`${label}, as a number`}
          hideLabel
          look="medium"
          inputMode="decimal"
          {...(numbersOnly && { placeholder: 'As in the program' })}
          value={typed ?? (numbersOnly && tuning[name] === undefined ? '' : inNumbers(now))}
          onChange={(text) => {
            if (typed === null) setBegan(now)
            setTyped(text)
          }}
          onFocus={() => { setIn(true) }}
          onBlur={() => {
            setIn(false)
            take()
          }}
          onKeyDown={(event) => {
            if (isComposing(event)) return
            if (event.key === 'Escape') {
              // The first one says the limits. The next one lets go of what was typed.
              if (trouble === undefined || isTold) {
                if (trouble === undefined || onUnfinished) take()
                else flushSync(() => { setTyped(null) })
                event.continuePropagation()
              } else take()
              return
            }
            // By itself every key would end here.
            if (event.key !== 'Enter') {
              event.continuePropagation()
              return
            }
            event.preventDefault()
            take()
          }}
          error={isTold ? trouble : undefined}
        />
        {typed !== null && !isIn && !isOff && !isTold && <p className="tune-says">{UNSENT}</p>}
      </div>
    </Row>
  )
}

function WordsRow({ setting, tuning, onChange, lines }: Of<'words'> & Pick<RowProps, 'lines'>) {
  const { name, label, says } = setting
  const value = String(valueOf(setting, tuning))
  const hint = useId()
  const box = useRef<HTMLDivElement>(null)
  const no = lines?.noTo(name)
  /** What stood there when the writing began, as with a number. */
  const [began, setBegan] = useState<string | null>(null)
  const isOff = use(AllOff) !== undefined
  const take = (isPressed: boolean) => {
    if (isOff) return
    const text = lines?.textOf(name)
    lines?.take(name, text === value && (began === null || text === began), isPressed)
    setBegan(null)
  }
  /** Whoever is in it is still writing. */
  const [isIn, setIn] = useState(false)
  useEffect(() => {
    // It comes below the line, and that can be the last one in sight.
    if (no !== undefined && box.current?.contains(document.activeElement)) box.current.scrollIntoView({ block: 'center' })
  }, [no])
  return (
    <Row name={label} says="">
      <div ref={box} className="fine-wide">
        <Field
          label={label}
          hideLabel
          look="medium"
          placeholder={says}
          aria-describedby={hint}
          value={lines?.textOf(name) ?? value}
          onChange={(text) => {
            if (began === null) setBegan(value)
            if (lines) lines.write(name, text)
            else onChange(name, text)
          }}
          onFocus={() => { setIn(true) }}
          onBlur={() => {
            setIn(false)
            take(false)
          }}
          onKeyDown={(event) => {
            if (isComposing(event)) return
            if (event.key === 'Enter') {
              event.preventDefault()
              take(true)
              return
            }
            // A field that goes isn't left first.
            if (event.key === 'Escape') take(false)
            event.continuePropagation()
          }}
        />
        {lines && <Refused what="Not changed.">{no}</Refused>}
        {!isIn && lines?.isUnsent(name, value) && <p className="tune-says">{UNSENT}</p>}
        <span id={hint} hidden>
          <Words>{says}</Words>
        </span>
      </div>
    </Row>
  )
}
