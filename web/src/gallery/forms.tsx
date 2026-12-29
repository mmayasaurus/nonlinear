import { useState } from 'react'
import { colorName, LabelDot, pickedColors, PriorityMark, ProjectMark, StatusMark, type PickedColor } from '../icons/marks.tsx'
import { faceName, faceNames, Portrait, type FaceName } from '../icons/portraits.tsx'
import { Button } from '../parts/button.tsx'
import { Answer, Choices, Swatches } from '../parts/choices.tsx'
import { Field } from '../parts/field.tsx'
import { Segments } from '../parts/segments.tsx'
import { Slider } from '../parts/slider.tsx'
import { Chip, Switch, Tick } from '../parts/tick.tsx'
import { Part, Row } from './part.tsx'

const efforts = ['Low', 'Medium', 'High', 'All it has']

export function Forms() {
  const [view, setView] = useState<'board' | 'list'>('board')
  const [kind, setKind] = useState<string | null>('review')
  const [color, setColor] = useState<PickedColor | null>('check')
  const [face, setFace] = useState<FaceName | null>('sheep-white')
  const [shows, setShows] = useState<string[]>(['Number', 'Priority'])
  const [checks, setChecks] = useState('crew')
  const [effort, setEffort] = useState(2)
  const [idea, setIdea] = useState(1.2)
  const [place, setPlace] = useState<'cloud' | 'folder' | 'none' | null>('cloud')
  return (
    <>
      <Part name="Fields">
        <div className="gallery-row" style={{ alignItems: 'flex-start', gap: 28 }}>
          <Field label="What should your agents call you?" defaultValue="The owner" width={300} />
          <Field
            label="What do its issues begin with?"
            defaultValue="TST"
            width={300}
            hint="The first one will be called TST-1. It takes 1 to 7 letters or digits, and starts with a letter."
          />
          <Field
            label="And a name"
            defaultValue="agent-a"
            width={300}
            error="Somebody has this name already. Take another one."
          />
          <Field label="Name" look="medium" defaultValue="Look and feel" width={300} />
          <Field label="Find one of your repositories" hideLabel icon="search" placeholder="Find one of your repositories" width={300} />
          <Field label="Can’t be changed" defaultValue="From the team" isDisabled width={300} />
        </div>
        <div style={{ maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field
            label="Your own answer"
            hideLabel
            placeholder="Or say it your way"
            end={<Button icon="send">Answer</Button>}
          />
          <Field label="Description" lines={3} defaultValue={'Dragging needs a mouse.\nLet me pick a card up with the space bar.'} />
          <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
            <Field label="Title" hideLabel look="bare" placeholder="What needs doing?" />
          </div>
        </div>
      </Part>
      <Part name="Ticks and switches">
        <Row name="To tick">
          <Tick label="Not ticked" />
          <Tick label="Ticked" defaultSelected />
          <Tick label="Some of them" isIndeterminate />
          <Tick label="Can’t now" isDisabled />
          <Tick label="Only the box" hideLabel defaultSelected />
        </Row>
        <Row name="On or off">
          <Switch label="Create another" />
          <Switch label="Create another" defaultSelected />
          <Switch label="Agents check each other’s work" defaultSelected>
            On
          </Switch>
          <Switch label="Can’t now" isDisabled />
        </Row>
        <Row name="On each card">
          {(['Number', 'Priority', 'Comments'] as const).map((name) => (
            <Chip
              key={name}
              isOn={shows.includes(name)}
              onChange={(isOn) => {
                setShows(isOn ? [...shows, name] : shows.filter((one) => one !== name))
              }}
            >
              {name}
            </Chip>
          ))}
          <Chip isOn off="Not while Nonlinear doesn’t answer" onChange={() => undefined}>
            Due
          </Chip>
        </Row>
        <Row name="To drag">
          <div style={{ display: 'flex', width: 240 }}>
            <Slider label="Effort" value={effort} says={efforts[effort] ?? ''} from={0} to={3} step={1} dots onChange={setEffort} onChangeEnd={setEffort} />
          </div>
          <div style={{ display: 'flex', width: 240 }}>
            <Slider label="Imagination" value={idea} from={0} to={2} step={0.02} onChange={setIdea} onChangeEnd={setIdea} />
          </div>
        </Row>
        <Row name="Side by side">
          <Segments
            label="Look at it as"
            size="medium"
            value={view}
            onChange={setView}
            choices={[
              { id: 'board', name: 'Board', icon: 'board' },
              { id: 'list', name: 'List', icon: 'list' },
            ]}
          />
          <Segments
            label="Who looks"
            value={checks}
            onChange={setChecks}
            choices={[
              { id: 'checks', name: 'Checks' },
              { id: 'crew', name: 'Another agent' },
              { id: 'you', name: 'You' },
            ]}
          />
        </Row>
      </Part>
      <Part name="One of many">
        <div className="gallery-two">
          <Choices
            label="It works like"
            look="lines"
            value={kind}
            onChange={setKind}
            choices={[
              { id: 'todo', name: 'To do', note: 'Ready for somebody to claim', icon: <StatusMark kind="todo" silent /> },
              { id: 'review', name: 'In review', note: 'Its pull request is open', icon: <StatusMark kind="review" silent /> },
              { id: 'canceled', name: 'Canceled', note: 'It won’t be done', icon: <StatusMark kind="canceled" silent /> },
              { id: 'gone', name: 'Duplicate', note: 'Not here', isDisabled: true, icon: <StatusMark kind="duplicate" silent /> },
            ]}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <Swatches
              label="Mark"
              showName
              value={color}
              onChange={setColor}
              choices={pickedColors.map((id) => ({ id, name: colorName(id), show: <ProjectMark color={id} size={22} /> }))}
            />
            <Swatches
              label="Color of the label"
              value={color}
              onChange={setColor}
              choices={pickedColors.map((id) => ({ id, name: colorName(id), show: <LabelDot color={id} /> }))}
            />
            <Swatches
              label="Face"
              value={face}
              onChange={setFace}
              choices={faceNames.slice(0, 6).map((id) => ({
                id,
                name: faceName(id),
                show: <Portrait name="agent-a" face={id} size={44} silent />,
              }))}
            />
            <Swatches
              label="Mark, while it is off"
              value={color}
              onChange={setColor}
              off="Not while Nonlinear doesn’t answer"
              choices={pickedColors.map((id) => ({ id, name: colorName(id), show: <ProjectMark color={id} size={22} /> }))}
            />
          </div>
        </div>
      </Part>

      <Part name="Answers">
        <div className="gallery-two">
          <Choices
            label="A second backup folder"
            value={place}
            onChange={setPlace}
            choices={[
              { id: 'cloud', name: 'iCloud Drive', note: 'Copied to the internet by itself', icon: 'cloud' },
              { id: 'folder', name: 'Another folder', note: 'Best on another disk. You choose it.', icon: 'folder' },
              { id: 'none', name: 'A phone', note: 'There is no way to do this yet.', icon: 'mac', isDisabled: true },
            ]}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <Answer note="Greyed out at the bottom, then gone." pick="agent-b’s pick" onPress={() => undefined}>
              Keep them for a day
            </Answer>
            <Answer note="You can still find them under Decisions." onPress={() => undefined}>
              Remove them right away
            </Answer>
            <Answer
              note="agent-a set it 1 minute ago."
              icon={<PriorityMark level={2} size={20} silent />}
              onPress={() => undefined}
            >
              Keep High
            </Answer>
            <Answer
              icon={<Portrait name="agent-a" face="sheep-white" silent />}
              isDisabled
              onPress={() => undefined}
            >
              Can’t now
            </Answer>
          </div>
        </div>
      </Part>
    </>
  )
}
