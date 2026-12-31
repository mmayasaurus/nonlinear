import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Answers, Panel } from './panel.tsx'

interface OnlyMeProps {
  onShow: () => Promise<void>
  returnTo: ReturnTo
  off?: string | undefined
}

/** Who sees a page that is only the owner's, and the one question before anybody else does. */
export function OnlyMe({ onShow, returnTo, off }: OnlyMeProps) {
  const [isAsking, setAsking] = useState(false)
  const change = useRef<HTMLButtonElement>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('show')
  const { sent, taken, isOwn } = useSentIt(isSending)
  const box = useGoesAway<HTMLElement>(returnTo, isOwn)
  return (
    <Panel ref={box} label="Who sees this page">
      <div className="docs-only-me">
        <Icon name="person" />
        <span><strong>Only you see this page.</strong> Agents can’t access it.</span>
        <Button
          ref={change}
          size="snug"
          again
          aria-expanded={isAsking}
          onPress={() => {
            setAsking(!isAsking)
          }}
        >
          Change…
        </Button>
      </div>
      {isAsking && (
        <div className="docs-panel-inside docs-only-me-ask">
          <h3>Let your agents see this page?</h3>
          <p>
            All agents on this project will be able to find, read, and edit this page.
            <br />
            Agents send what they read to their AI provider.
          </p>
          <Answers
            sending={isSending ? 'show' : undefined}
            answers={[
              {
                id: 'show',
                name: 'Share with project agents',
                off,
                onPress: () => {
                  sent()
                  send('show', onShow, () => {
                    taken()
                    toast({ text: 'Shared with project agents', icon: 'check' })
                  })
                },
              },
              {
                id: 'keep',
                name: 'Keep private',
                isQuiet: true,
                onPress: () => {
                  setAsking(false)
                  // This answer goes with the question.
                  change.current?.focus()
                },
              },
            ]}
          />
          {problem !== undefined && <Refused what="This page is still private.">{problem}</Refused>}
        </div>
      )}
    </Panel>
  )
}
