import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { GoBack, type GoBackProps } from './go-back.tsx'

type Yes = ReactElement<{ onPressStart?: () => void; onPress: () => void }>
type Question = ReactElement<{ actions: ReactElement<{ children: [unknown, Yes] }> }>

const since = { issues: 1, comments: 2, others: 3 }
for (const change of [{ since: { ...since, comments: 4 } }, { working: 2 }, { to: 2000 }, { keptAs: 'another folder' }]) {
  test(`a press begun before the question changed doesn't count: ${Object.keys(change).join()}`, () => {
    const onGoBack = vi.fn()
    const props: GoBackProps = { isOpen: true, to: 1000, since, working: 1, keptAs: 'here', state: 'asks', onClose: vi.fn(), onGoBack }
    function Press() {
      // Draw the same question again between pressing down and letting go.
      const [down, setDown] = useState(false)
      const question = GoBack(down ? { ...props, ...change } : props) as Question
      const button = question.props.actions.props.children[1].props
      if (!down) {
        button.onPressStart?.()
        setDown(true)
      } else {
        button.onPress()
        expect(onGoBack).not.toHaveBeenCalled()
        button.onPressStart?.()
        button.onPress()
        expect(onGoBack).toHaveBeenCalledExactlyOnceWith('since' in change ? change.since : since)
      }
      return null
    }
    renderToStaticMarkup(<Press />)
  })
}
