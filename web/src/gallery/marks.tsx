import { Icon } from '../icons/icon.tsx'
import { icons, type IconName } from '../icons/icons.ts'
import {
  Flag,
  flagKinds,
  Grip,
  LabelDot,
  Logo,
  colorName,
  pickedColors,
  PriorityMark,
  priorities,
  priorityName,
  ProjectMark,
  StatusMark,
  statusKinds,
  statusName,
} from '../icons/marks.tsx'
import { ElsewherePortrait, faceName, faceNames, OurPortrait, Portrait } from '../icons/portraits.tsx'
import { Part, Row } from './part.tsx'

const grounds = ['side', 'panel', 'card', 'well', 'sel', 'soft'] as const

export function Marks() {
  return (
    <>
      <Part name="Icons">
        <div className="gallery-row">
          {(Object.keys(icons) as IconName[]).map((name) => (
            <span key={name} className="gallery-named">
              <Icon name={name} />
              {name}
            </span>
          ))}
        </div>
      </Part>
      <Part name="Marks">
        <Row name="Status">
          {statusKinds.map((kind) => (
            <span key={kind} className="gallery-named">
              <StatusMark kind={kind} silent />
              {statusName(kind)}
            </span>
          ))}
        </Row>
        <Row name="Priority">
          {priorities.map((level) => (
            <span key={level} className="gallery-named">
              <PriorityMark level={level} silent />
              {priorityName(level)}
            </span>
          ))}
        </Row>
        <Row name="Flags">
          {flagKinds.map((kind) => (
            <Flag key={kind} kind={kind} />
          ))}
        </Row>
        <Row name="On each ground">
          {grounds.map((ground) => (
            <span
              key={ground}
              className="gallery-ground"
              style={{ background: `var(--${ground})`, '--ko': `var(--${ground})` } as object}
            >
              {ground}
              <StatusMark kind="done" />
              <StatusMark kind="stuck" />
              <StatusMark kind="review" />
              <PriorityMark level={1} />
              <PriorityMark level={3} />
              <Icon name="flag" />
            </span>
          ))}
        </Row>
        <Row name="Projects, labels">
          {pickedColors.map((color) => (
            <span key={color} className="gallery-named">
              <ProjectMark color={color} />
              <LabelDot color={color} />
              {colorName(color)}
            </span>
          ))}
          <Logo />
        </Row>
        <Row name="To hold">
          <Grip />
        </Row>
      </Part>
      <Part name="Portraits">
        <div className="gallery-row">
          {faceNames.map((face) => (
            <span key={face} className="gallery-named" style={{ width: 200 }}>
              <Portrait name={faceName(face)} face={face} size={44} silent />
              {faceName(face)}
            </span>
          ))}
        </div>
        <Row name="Sizes">
          {[18, 20, 22, 24, 32, 40, 44, 52].map((size) => (
            <Portrait key={size} name="agent-a" face="sheep-four-horns" size={size} />
          ))}
          <Portrait name="Owner" owner size={32} />
          <Portrait name="agent-b" size={32} />
        </Row>
        <Row name="Nonlinear itself">
          <OurPortrait size={32} />
          <OurPortrait size={52} />
        </Row>
        <Row name="The owner in another window, beside their own portrait for this one">
          <ElsewherePortrait size={32} />
          <Portrait name="You" owner size={32} silent />
        </Row>
      </Part>
    </>
  )
}
