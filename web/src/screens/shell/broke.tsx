import { Component, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Head } from './head.tsx'

interface BrokeProps {
  /** What the screen is called. */
  name: string
  children: ReactNode
}

/** Around one screen. If something in it goes wrong while it is drawn, only that screen is
    gone: the sidebar and everything else in the window go on. What was written in a field is
    a draft in the store, so it is there again when the screen is. */
export class Broke extends Component<BrokeProps, { wrong: string | undefined }> {
  override state: { wrong: string | undefined } = { wrong: undefined }

  static getDerivedStateFromError(error: unknown) {
    return { wrong: error instanceof Error ? error.message : String(error) }
  }

  override render() {
    const { wrong } = this.state
    if (wrong === undefined) return this.props.children
    return (
      <>
        <Head title={this.props.name} />
        <div className="nowhere" role="alert">
          <Empty
            icon="blocked"
            title="This screen stopped working"
            actions={
              <Button
                look="primary"
                onPress={() => {
                  this.setState({ wrong: undefined })
                }}
              >
                Try again
              </Button>
            }
            note={`What went wrong: ${wrong}`}
          >
            Something in it went wrong, so it can’t be shown. The rest of the window works as before. What you wrote in a
            field is kept as a draft, and is there again when the screen is.
          </Empty>
        </div>
      </>
    )
  }
}
