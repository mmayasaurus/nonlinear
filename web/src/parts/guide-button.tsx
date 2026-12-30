import { use } from 'react'
import { Around } from '../screens/shell/around.ts'
import { IconButton } from './button.tsx'
import { AllOff } from './off.tsx'

/** Only a head in the window has a guide. A dialog over a screen has its own sign. */
export function GuideButton() {
  const guide = use(Around)?.guide
  if (!guide) return null
  return (
    <AllOff value={undefined}>
      <IconButton
        icon="help"
        size={32}
        iconSize={19}
        label={guide.isOpen ? 'Close guide' : 'Open guide for this screen'}
        data-guide-sign
        aria-expanded={guide.isOpen}
        onPress={guide.toggle}
      />
    </AllOff>
  )
}
