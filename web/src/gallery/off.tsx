import { useEffect, useState } from 'react'
import { Button, IconButton } from '../parts/button.tsx'
import { Answer, Choices } from '../parts/choices.tsx'
import { DayPick } from '../parts/day-pick.tsx'
import { Field } from '../parts/field.tsx'
import { Menu, MenuItem, SubMenu } from '../parts/menu.tsx'
import { Picker } from '../parts/picker.tsx'
import { Popup } from '../parts/popup.tsx'
import { Segments } from '../parts/segments.tsx'
import { Slider } from '../parts/slider.tsx'
import { Switch, Tick } from '../parts/tick.tsx'
import { toast } from '../parts/toast.tsx'
import { Part, Row } from './part.tsx'

const words = 'Unavailable while Nonlinear isn’t responding'
const sizes = [
  { id: 'roomy', name: 'Roomy' },
  { id: 'compact', name: 'Compact' },
] as const
const levels = ['Urgent', 'High', 'Medium'].map((name) => ({ id: name, name }))

/** Everything that can be off, and says why. The tests let the server come back. */
export function Off() {
  const [off, setOff] = useState<string | undefined>(words)
  const [level, setLevel] = useState<string | null>('High')
  const [text, setText] = useState('Two agents can’t claim the same issue')
  const [way, setWay] = useState('')
  const [reason, setReason] = useState('')
  const [more, setMore] = useState('')
  const [due, setDue] = useState<string | null>(null)
  const [ticked, setTicked] = useState(true)
  const [much, setMuch] = useState(4)
  const [size, setSize] = useState<'roomy' | 'compact'>('roomy')
  useEffect(() => {
    const change = () => {
      setOff((now) => (now === undefined ? words : undefined))
    }
    window.addEventListener('gallery-answers', change)
    return () => {
      window.removeEventListener('gallery-answers', change)
    }
  }, [])
  const pressed = () => {
    toast({ text: 'It was pressed' })
  }
  return (
    <Part name="Off, and why">
      <Row name="Buttons">
        <Button look="primary" keys="⌘ Enter" off={off} onPress={pressed}>
          Create issue
        </Button>
        <Button off={off} onPress={pressed}>
          End claim
        </Button>
        <Button look="quiet" icon="clip" off={off} onPress={pressed}>
          Attach
        </Button>
        <Button look="danger" off={off} onPress={pressed}>
          Remove it
        </Button>
        <Button look="text" off={off} onPress={pressed}>
          Ask again
        </Button>
        <IconButton icon="trash" label="Throw it away" off={off} onPress={pressed} />
      </Row>
      <Row name="What would open">
        <Menu label="Give it to" side="bottom start" button={<Button off={off}>Give it to…</Button>}>
          <MenuItem onAction={pressed}>agent-a</MenuItem>
        </Menu>
        <Popup label="Flags" side="bottom start" button={<IconButton icon="flag" label="Put a flag on it" off={off} />}>
          <p style={{ padding: 12 }}>It opened</p>
        </Popup>
        <Popup label="A reason" side="bottom start" button={<Button off={off}>Give a reason</Button>}>
          <div style={{ display: 'grid', gap: 10, padding: 14 }}>
            <Field label="Why" value={reason} onChange={setReason} />
            <Button onPress={pressed}>Keep it</Button>
            <Popup
              label="More of it"
              side="bottom start"
              button={<Button off={more === 'Nothing' ? 'There is nothing more to say' : undefined}>Say more</Button>}
            >
              <div style={{ display: 'grid', gap: 10, padding: 14 }}>
                <Field label="What else" value={more} onChange={setMore} />
                <Button onPress={pressed}>Add it</Button>
              </div>
            </Popup>
          </div>
        </Popup>
        <DayPick
          label="Due"
          side="bottom start"
          value={due}
          onChange={setDue}
          button={<Button icon="calendar" off={off}>{due ?? 'No day yet'}</Button>}
        />
        <Picker label="Priority" look="plain" none="None" choices={levels} value={level} onChange={setLevel} off={off} />
        <Picker label="Priority in a row" none="None" caret choices={levels} value={level} onChange={setLevel} off={off} />
      </Row>
      <Row name="In a menu">
        <Menu label="More" side="bottom start" width={270} button={<Button icon="more">What is behind it</Button>}>
          <MenuItem icon="link">Copy the link</MenuItem>
          <MenuItem icon="trash" off={off} onAction={pressed}>
            Move to Trash
          </MenuItem>
          <SubMenu icon="crew" label="Give it to" off={off}>
            <MenuItem>agent-a</MenuItem>
          </SubMenu>
          <SubMenu icon="folder" label="Move it to" note="Its project stays behind">
            <MenuItem>Website</MenuItem>
          </SubMenu>
        </Menu>
      </Row>
      <Row name="To tick">
        <Tick label="Marked as met" isSelected={ticked} onChange={setTicked} off={off} />
        <Switch label="Pause the work" isSelected={ticked} onChange={setTicked} off={off} />
        <Segments label="Row height" choices={sizes} value={size} onChange={setSize} off={off} />
      </Row>
      <Row name="To drag">
        <div style={{ display: 'flex', width: 220 }}>
          <Slider label="How much" value={much} from={0} to={10} step={1} onChange={setMuch} onChangeEnd={setMuch} off={off} />
        </div>
      </Row>
      <div className="gallery-two">
        <Field label="Title" value={text} onChange={setText} off={off} />
        <form
          onSubmit={(event) => {
            event.preventDefault()
            toast({ text: 'It was sent' })
          }}
        >
          <Field label="Say it your way" hideLabel placeholder="Or write your own answer" value={way} onChange={setWay} off={off} hint="Whoever asked reads it" />
        </form>
        <Field label="What it is about" lines={2} value={text} onChange={setText} off={off} />
        <Field label="Its old name" value={text} onChange={setText} off={off && 'Not while it is retired'} />
        <Choices
          label="How tall?"
          choices={[
            { id: 'roomy', name: 'Roomy', note: 'Easy to read', icon: 'list' },
            { id: 'compact', name: 'Compact', note: 'More on one screen', icon: 'list' },
          ]}
          value={size}
          onChange={setSize}
          off={off}
        />
        <Answer note="Greyed out at the bottom, then gone." pick="agent-a’s pick" onPress={pressed} off={off}>
          Keep them for a day
        </Answer>
      </div>
    </Part>
  )
}
