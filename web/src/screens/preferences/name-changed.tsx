import { BothValues } from '../../parts/both-values.tsx'
import { useNotNow } from '../../store/hooks.tsx'
import { words } from '../../store/words.ts'
import type { NameChanged as Changed } from './owners-name.ts'

/** The owner's name was changed elsewhere while it was written here. Both are shown, and neither
    is written over unseen, as `NotSaved` does it for a field of a thing. */
export function NameChanged({ changed }: { changed: Changed }) {
  const off = useNotNow()
  const { isOpen, now, mine, isAnother, onKeep, onChange, onClose } = changed
  return (
    <BothValues
      title="Your name is another one by now"
      sub={isAnother ? words.changedAgain : 'It was changed after you began to write.'}
      isOpen={isOpen}
      onClose={onClose}
      answers={[
        { press: words.keep(now), note: words.itIsThere, onPress: onKeep, off },
        { press: words.changeTo(mine), note: words.youWanted, onPress: onChange, off },
      ]}
    />
  )
}
