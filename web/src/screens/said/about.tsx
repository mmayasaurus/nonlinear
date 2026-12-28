import { Button } from '../../parts/button.tsx'
import { Popup } from '../../parts/popup.tsx'
import './about.css'

interface AboutProps {
  /** What it tells, as a name for the button: "What an agent is". */
  what: string
  /** The explanation, in a sentence or two. */
  children: string
}

/** What a word means, behind a little "i". It never stands in the open: most people know the
    word, and whoever doesn't finds it here. What costs money, or who can read something, is
    no explanation of a word, and stays in the open. */
export function About({ what, children }: AboutProps) {
  return (
    <span className="about">
      <Popup
        label={what}
        side="bottom start"
        width={300}
        button={
          <Button look="quiet" size="tiny" label={what}>
            i
          </Button>
        }
      >
        <p className="about-words">{children}</p>
      </Popup>
    </span>
  )
}
