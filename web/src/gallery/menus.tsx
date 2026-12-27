import { useRef, useState } from 'react'
import { Icon } from '../icons/icon.tsx'
import {
  FlagMark,
  flagKinds,
  flagName,
  PriorityMark,
  priorities,
  priorityName,
  ProjectMark,
  StatusMark,
  statusKinds,
  statusName,
} from '../icons/marks.tsx'
import { Portrait } from '../icons/portraits.tsx'
import { Button, IconButton } from '../parts/button.tsx'
import { Keys } from '../parts/keys.tsx'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../parts/menu.tsx'
import { Picker, type PickerChoice } from '../parts/picker.tsx'
import { Ask, Popup } from '../parts/popup.tsx'
import { Segments } from '../parts/segments.tsx'
import { Part, Row } from './part.tsx'

const statuses: PickerChoice<string>[] = statusKinds
  .filter((kind) => kind !== 'stuck')
  .map((kind) => ({
    id: kind,
    name: statusName(kind),
    icon: <StatusMark kind={kind} size={16} silent />,
  }))
const levels: PickerChoice<number>[] = priorities.map((level) => ({
  id: level,
  name: priorityName(level),
  icon: <PriorityMark level={level} size={15} silent />,
}))
const labels: PickerChoice<number>[] = [
  { id: 1, name: 'Database', group: 'Area', right: 9 },
  { id: 2, name: 'Screens', group: 'Area', right: 14 },
  { id: 3, name: 'Small', group: 'Size', right: 12 },
  { id: 4, name: 'Big', group: 'Size', right: 5 },
  { id: 5, name: 'Old idea', group: 'In no group', right: 11, isDisabled: true, note: 'It is in the trash' },
]
const crew: PickerChoice<string>[] = [
  { id: 'a', name: 'agent-a', icon: <Portrait name="agent-a" face="sheep-white" size={20} silent /> },
  { id: 'b', name: 'agent-b', icon: <Portrait name="agent-b" face="skein-yellow" size={20} silent /> },
]

export function Menus() {
  const [flags, setFlags] = useState(['stuck', 'waiting_on_you'])
  const [isNot, setIsNot] = useState('is')
  const [group, setGroup] = useState('status')
  const [status, setStatus] = useState<string | null>('progress')
  const [level, setLevel] = useState<number | null>(3)
  const [label, setLabel] = useState<number[]>([])
  const [owner, setOwner] = useState<string | null>(null)
  const [unknown, setUnknown] = useState([99])
  const [left, setLeft] = useState<string | null>('gone')
  const [asking, setAsking] = useState(false)
  const card = useRef<HTMLDivElement>(null)

  return (
    <>
      <Part name="Menus">
        <Row name="Things to do">
          <Menu label="Old idea" side="bottom start" width={248} button={<IconButton icon="more" label="More" />}>
            <MenuItem icon="write">Change its name</MenuItem>
            <MenuItem icon="brush">Change its color</MenuItem>
            <SubMenu icon="folder" label="Move it to a group">
              <MenuItem>Area</MenuItem>
              <MenuItem>Size</MenuItem>
            </SubMenu>
            <MenuItem icon="same">Join it with another label…</MenuItem>
            <MenuItem icon="crew" isDisabled note="It has only one place already">
              Give it to a team
            </MenuItem>
            <MenuRule />
            <MenuItem icon="trash">Put it in the trash</MenuItem>
          </Menu>
          <Menu label="This issue" side="bottom start" width={300} button={<Button>With keys</Button>}>
            <MenuSection title="On this issue">
              <MenuItem icon={<StatusMark kind="progress" size={17} silent />} right={<Keys press={['S']} />}>
                Change the status
              </MenuItem>
              <MenuItem icon={<PriorityMark level={2} silent />} right={<Keys press={['P']} />}>
                Change the priority
              </MenuItem>
            </MenuSection>
            <MenuSection title="Anywhere">
              <MenuItem icon="undo" right={<Keys press={['⌘', 'Z']} />}>
                Undo the last change
              </MenuItem>
            </MenuSection>
          </Menu>
          <Menu
            label="Group by"
            side="bottom start"
            button={<Button>One of them</Button>}
          >
            <MenuSection
              label="Group by"
              value={group}
              onChange={setGroup}
            >
              <MenuItem id="status">Status</MenuItem>
              <MenuItem id="who">Who has it</MenuItem>
              <MenuItem id="priority">Priority</MenuItem>
              <MenuItem id="nothing">Nothing</MenuItem>
            </MenuSection>
          </Menu>
        </Row>
        <Row name="Filter">
          <Menu
            label="Filter"
            side="bottom start"
            width={208}
            search="Filter by"
            button={
              <Button look="quiet" icon="filter">
                Filter
              </Button>
            }
          >
            <SubMenu
              icon="flag"
              label="Flag"
              width={246}
              head={
                <>
                  Flag
                  <Segments
                    label="Which ones"
                    value={isNot}
                    onChange={setIsNot}
                    choices={[
                      { id: 'is', name: 'is' },
                      { id: 'not', name: 'is not' },
                    ]}
                  />
                </>
              }
            >
              <MenuSection
                label="Flags"
                several
                value={flags}
                onChange={setFlags}
              >
                {flagKinds.map((kind, i) => (
                  <MenuItem
                    key={kind}
                    id={kind}
                    text={flagName(kind)}
                    icon={<FlagMark kind={kind} size={17} silent />}
                    right={1 + (i % 3)}
                  >
                    {flagName(kind)}
                  </MenuItem>
                ))}
              </MenuSection>
            </SubMenu>
            <SubMenu icon={<StatusMark kind="todo" size={16} silent />} label="Status">
              <MenuItem>To do</MenuItem>
            </SubMenu>
            <SubMenu icon="crew" label="Who has it">
              <MenuItem>agent-a</MenuItem>
            </SubMenu>
            <SubMenu icon={<PriorityMark level={2} silent />} label="Priority">
              <MenuItem>Urgent</MenuItem>
            </SubMenu>
          </Menu>
        </Row>
      </Part>

      <Part name="Pickers">
        <Row name="In a row">
          <Picker label="Status" none="Status" choices={statuses} value={status} onChange={setStatus} />
          <Picker label="Priority" none="Priority" choices={levels} value={level} onChange={setLevel} />
          <Picker
            label="Labels"
            none="Label"
            icon="tag"
            search="Find a label"
            several
            choices={labels}
            value={label}
            onChange={setLabel}
          />
          <Picker label="Owner" none="Owner" icon="person" choices={crew} value={owner} onChange={setOwner} />
          <Picker label="Area" none="Area" icon="folder" choices={crew} value={null} onChange={setOwner} isDisabled />
        </Row>
        <Row name="Not in the list">
          <Picker
            label="One in the trash"
            none="Label"
            several
            choices={labels}
            value={unknown}
            onChange={setUnknown}
          />
          <Picker label="Owner who has left" none="Owner" choices={crew} value={left} onChange={setLeft} />
        </Row>
        <Row name="With a caret">
          <Picker label="Sort by" none="Status" caret choices={statuses} value={status} onChange={setStatus} />
        </Row>
        <Row name="With no edge">
          <Picker label="Status" look="plain" none="No status" choices={statuses} value={status} onChange={setStatus} />
          <Picker label="Owner" look="plain" none="Nobody" choices={crew} value={owner} onChange={setOwner} />
        </Row>
        <Row name="Behind a word">
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            New issue in
            <Picker label="Team" look="beside" caret none="Which team?" choices={crew} value="a" onChange={setOwner} />
          </span>
          <span style={{ display: 'inline-flex', paddingLeft: 9 }}>
            <Picker label="In a narrow box" look="plain" none="Database" choices={crew} value={null} onChange={setOwner} />
          </span>
        </Row>
        <div style={{ width: 300 }}>
          <Picker label="Font" showLabel look="field" size="medium" none="None" choices={crew} value="a" onChange={setOwner} />
        </div>
        <div style={{ width: 300 }}>
          <Picker
            label="Which one leads it?"
            showLabel
            look="field"
            none="Nobody yet"
            search="Find an agent"
            choices={crew}
            value={owner}
            onChange={setOwner}
            hint="It can have a name that is used only here."
          />
        </div>
      </Part>

      <Part name="Small windows">
        <Row name="Popup">
          <Popup
            label="Why TST-21 needs a look"
            side="bottom start"
            width={330}
            button={<Button size="small">+1</Button>}
          >
            {(close) => (
              <div style={{ padding: '12px 14px' }}>
                <h3>Why TST-21 needs a look</h3>
                <p style={{ margin: '9px 0' }}>It stops after the first page every time.</p>
                <Button look="text" onPress={close}>
                  Take it off
                </Button>
              </div>
            )}
          </Popup>
        </Row>
        <Row name="Ask">
          <div ref={card} className="gallery-ground" style={{ border: '1px solid var(--line)' }}>
            <ProjectMark color="prog" /> TST-14, a card
            <Icon name="flag" />
          </div>
          <Button
            onPress={() => {
              setAsking(true)
            }}
          >
            Move the card
          </Button>
          <Ask
            anchor={card}
            isOpen={asking}
            onClose={() => {
              setAsking(false)
            }}
            title="agent-a has this"
            about="TST-14, Two agents can’t claim the same issue"
            note="For 12 min, last heard from less than a minute ago"
            lead={<Portrait name="agent-a" face="sheep-white" size={34} silent />}
            answers={
              <>
                <Button
                  look="primary"
                  onPress={() => {
                    setAsking(false)
                  }}
                >
                  Move it, end the claim
                </Button>
                <Button
                  onPress={() => {
                    setAsking(false)
                  }}
                >
                  Leave it
                </Button>
              </>
            }
          >
            In To do nobody works on it, so its claim ends. What it found out stays with the issue.
          </Ask>
        </Row>
      </Part>
    </>
  )
}
