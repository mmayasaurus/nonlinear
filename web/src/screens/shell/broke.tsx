import { Component, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { toast } from '../../parts/toast.tsx'
import { Head } from './head.tsx'

interface BrokeProps {
  /** What it is called. */
  name: string
  /** How it says that it broke.
      - `screen`: in its own place, with a way to try again.
      - `piece`: it goes, and a message says so. For what is small, such as a number in the
        sidebar, and for what stands over the page.
      - `window`: in the place of everything. */
  as?: 'screen' | 'piece' | 'window'
  /** For a piece, once it is gone: to close what was open. */
  onBroke?: () => void
  /** For a piece that `onBroke` took away with everything around it: opens it again. */
  onAgain?: () => void
  /** For a screen: it broke, or it is there again. What had the focus can be gone with it. */
  onTurned?: (() => void) | undefined
  /** For a screen: the choices in its address. With others it is tried again by itself, since
      only the board can be broken and not the list. */
  choices?: string
  /** A control that still works without the part supplied by the screen. */
  fallback?: ReactNode
  children: ReactNode
}

const rest = 'The rest of the window works as before.'
const kept = 'Your text is saved as a draft. It’ll reappear when this screen loads.'

/** Around whatever is not the window's own code: a screen, the number that a screen gives its
    entry, something that is always there. If one of them goes wrong while it is drawn, only it
    is gone, and the sidebar and everything else go on. What was written in a field is a draft
    in the store, so nothing typed is lost. */
export class Broke extends Component<BrokeProps, { wrong: string | undefined }> {
  override state: { wrong: string | undefined } = { wrong: undefined }

  static getDerivedStateFromError(error: unknown) {
    return { wrong: error instanceof Error ? error.message : String(error) }
  }

  override componentDidCatch(error: unknown) {
    const { name, as, onBroke, onTurned } = this.props
    onTurned?.()
    if (as !== 'piece') return
    toast({
      text: `${name} stopped working.`,
      note: `${rest} What went wrong: ${error instanceof Error ? error.message : String(error)}`,
      wrong: true,
      stays: true,
      action: { name: 'Try again', onPress: this.again },
    })
    onBroke?.()
  }

  override componentDidUpdate(was: BrokeProps, before: { wrong: string | undefined }) {
    if (before.wrong === undefined) return
    if (this.state.wrong === undefined) this.props.onTurned?.()
    else if (was.choices !== this.props.choices) this.setState({ wrong: undefined })
  }

  again = () => {
    if (this.props.onAgain) this.props.onAgain()
    else this.setState({ wrong: undefined })
  }

  override render() {
    const { wrong } = this.state
    const { name, as = 'screen', children } = this.props
    if (wrong === undefined) return children
    if (as === 'piece') return this.props.fallback ?? null
    const said = (
      <div className="nowhere" role="alert">
        <Empty
          icon="blocked"
          title={as === 'window' ? 'This window stopped working' : 'This screen stopped working'}
          actions={<Button look="primary" onPress={this.again}>Try again</Button>}
          note={`What went wrong: ${wrong}`}
        >
          {as === 'window'
            ? `This screen couldn’t load. Your issues are safe, and agents can keep working. ${kept}`
            : `Something in it went wrong, so it can’t be shown. ${rest} ${kept}`}
        </Empty>
      </div>
    )
    if (as === 'window') {
      return (
        <main className="main main-alone window-broke" tabIndex={-1}>
          <Head title={name} />
          {said}
        </main>
      )
    }
    return (
      <>
        <Head title={name} />
        {said}
      </>
    )
  }
}
