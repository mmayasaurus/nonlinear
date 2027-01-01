import { StatusMark } from '../icons/marks.tsx'
import { Icon } from '../icons/icon.tsx'
import { When } from './ago.tsx'
import { AnyWords } from './any-words.tsx'
import { InParts } from './both-values.tsx'
import { Button, Lead } from './button.tsx'
import { Dialog } from './dialog.tsx'
import './toast.css'
import './not-saved.css'

/** A change that isn't saved, for somebody to decide about. */
export interface NotSavedLine {
  id: number
  /** "The title of TST-14". */
  what: string
  before?: number
  /** Why it isn't saved. If the server refused it, that is its own sentence. */
  says: string
  /** What somebody wrote there. It can be selected and copied. */
  texts: readonly { name: string; text: string }[]
  /** Somebody else changed the same: shows both values. */
  onBoth?: () => void
  onAgain?: () => void
  onDrop?: () => void
  onCopy?: () => void
}

const changes = (count: number) => (count === 1 ? '1 change' : `${String(count)} changes`)

/** Says at the bottom of the window that something isn't saved, for as long as that is so. It
    can't be closed, because then nobody would know any more. It goes into `Toasts`. */
export function NotSavedBar({
  count,
  waiting,
  onLook,
}: {
  /** Those that somebody has to decide about. */
  count: number
  /** Those that are saved by themselves as soon as Nonlinear answers. */
  waiting: number
  onLook: () => void
}) {
  if (count + waiting === 0) return null
  const until = `only in this window until Nonlinear responds`
  return (
    <div className="not-saved-bar">
      <Lead icon={count > 0 ? <StatusMark kind="stuck" silent /> : <Icon name="pause" />} size={18} />
      <span className="not-saved-words">
        <span className={count > 0 && waiting > 0 ? 'not-saved-first' : undefined} data-wrong={count > 0 || undefined}>
          {count > 0
            ? `${changes(count)} ${count === 1 ? 'isn’t' : 'aren’t'} saved`
            : `${changes(waiting)} ${waiting === 1 ? 'is' : 'are'} ${until}`}
        </span>
        {count > 0 && waiting > 0 && (
          <span className="not-saved-note">
            {waiting} more {waiting === 1 ? 'is' : 'are'} {until}
          </span>
        )}
      </span>
      <Button size="small" onPress={onLook}>
        {count + waiting === 1 ? 'Review change' : 'Review changes'}
      </Button>
    </div>
  )
}

/** All of them, each with what was written, and what can be done about it. */
export function NotSavedList({
  lines,
  isOpen,
  onClose,
}: {
  lines: readonly NotSavedLine[]
  isOpen: boolean
  onClose: () => void
}) {
  return (
    <Dialog
      title="Not saved"
      sub="This window holds changes until you save or discard them. Closing it sooner could lose those changes."
      close="Close and keep changes"
      width={640}
      isOpen={isOpen}
      onClose={onClose}
    >
      <ul className="not-saved">
        {lines.map(({ id, what, before, says, texts, onBoth, onAgain, onDrop, onCopy }) => (
          <li key={id} aria-label={what}>
            <h3><AnyWords>{what}</AnyWords></h3>
            {before !== undefined && <When at={before} form="line" />}
            <p><AnyWords>{says}</AnyWords></p>
            {texts.map(({ name, text }, i) => (
              <div key={i}>
                {texts.length > 1 && <small><AnyWords>{name}</AnyWords></small>}
                <InParts key={text} label={`${what}: ${name}`} text={text} className="not-saved-text" />
              </div>
            ))}
            {(onBoth ?? onAgain ?? onDrop ?? onCopy) && (
              <div className="not-saved-answers">
                {onCopy && <Button onPress={onCopy}>Copy draft</Button>}
                {onDrop && (
                  <Button look="quiet" onPress={onDrop}>
                    Discard change
                  </Button>
                )}
                {onAgain && <Button onPress={onAgain}>Retry save</Button>}
                {onBoth && <Button onPress={onBoth}>Compare both</Button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
