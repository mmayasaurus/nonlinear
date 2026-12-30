import { Button, IconButton } from '../parts/button.tsx'
import { FromOutside } from '../icons/marks.tsx'
import { Part, Row } from './part.tsx'

const looks = ['primary', 'secondary', 'quiet', 'plain', 'danger', 'text'] as const

export function Buttons() {
  return (
    <Part name="Buttons">
      {looks.map((look) => (
        <Row key={look} name={look}>
          <Button look={look}>Create issue</Button>
          <Button look={look} icon="plus">
            New issue
          </Button>
          <Button look={look} keys="⌘ Enter">
            Create issue
          </Button>
          <Button look={look} isDisabled>
            Can’t now
          </Button>
          <Button look={look} isPending>
            Saving
          </Button>
        </Row>
      ))}
      <Row name="Sizes">
        {(['small', 'snug', 'medium', 'tall', 'large'] as const).map((size) => (
          <Button key={size} size={size} icon="undo">
            Undo
          </Button>
        ))}
      </Row>
      <Row name="Behind flags">
        <Button size="tiny" label="2 more, show all">
          +2
        </Button>
        <FromOutside />
      </Row>
      <Row name="Icon buttons">
        <IconButton icon="search" label="Search" iconSize={18} />
        <IconButton icon="write" label="New issue" iconSize={18} framed />
        <IconButton icon="close" label="Close" size={28} iconSize={15} />
        <IconButton icon="more" label="More" size={32} iconSize={18} />
        <IconButton icon="close" label="Deselect all" size={34} />
        <IconButton icon="trash" label="Trash" isDisabled />
      </Row>
    </Part>
  )
}
