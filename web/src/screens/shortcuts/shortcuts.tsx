import { Heading } from 'react-aria-components/Dialog'
import { Icon } from '../../icons/icon.tsx'
import { capsFor, capsOfLine, keyGroups, type Does } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './shortcuts.css'

interface ShortcutsProps {
  isOpen: boolean
  onClose: () => void
  /** Whether what a key does is there in this window. Without it all of them are. */
  isThere?: ((does: Does) => boolean) | undefined
  hasIssue?: boolean
  /** Opens the guide for the screen behind this list. */
  onGuide?: (() => void) | undefined
}

/** The list of all shortcuts. It comes from `src/keys.ts`, as what the keys do. */
export function Shortcuts({ isOpen, onClose, isThere = () => true, hasIssue = true, onGuide }: ShortcutsProps) {
  const app = typeof window !== 'undefined' && window.givenWindow !== undefined
  const cycle = app ? 'Tab' : '`'
  const groups = keyGroups
    .map((group) => ({ ...group, lines: group.lines.filter(({ does }) => does.some(({ id }) => isThere(id))) }))
    .filter(({ lines }) => lines.length > 0)
  return (
    <Dialog label="Shortcuts" width={760} isOpen={isOpen} onClose={onClose} close="Close">
      <Scroller label="Shortcuts" className="shortcuts">
        <header className="shortcuts-head">
          <Heading slot="title">Shortcuts</Heading>
          <p>Single-key shortcuts are off while you type.</p>
        </header>
        <div className="shortcuts-sides">
          {(['left', 'right'] as const).map((side) => (
            <div key={side} className="shortcuts-side">
              {groups
                .filter((group) => group.side === side)
                .map(({ title: name, lines }) => (
                  <section key={name}>
                    <h3>{name}</h3>
                    <dl>
                      {lines.map((line) => (
                        <div key={line.words} className="shortcuts-line">
                          <dt>{line.words}</dt>
                          <dd>
                            <Keys press={capsOfLine(line)} />
                          </dd>
                        </div>
                      ))}
                      {/* These are handled separately by the window and by Favorites and Snooze. */}
                      {lines.some(({ does }) => does.some(({ id }) => id === 'back')) && (
                        <>
                          <div className="shortcuts-line"><dt>Back</dt><dd><Keys press={['⌘', '[']} /></dd></div>
                          <div className="shortcuts-line"><dt>Forward</dt><dd><Keys press={['⌘', ']']} /></dd></div>
                          {app && <>
                            <div className="shortcuts-line"><dt>New window tab</dt><dd><Keys press={['⌘', 'T']} /></dd></div>
                            <div className="shortcuts-line"><dt>Close window tab</dt><dd><Keys press={['⌘', 'W']} /></dd></div>
                            <div className="shortcuts-line"><dt>Reopen the last closed window tab</dt><dd><Keys press={['⇧', '⌘', 'T']} /></dd></div>
                            <div className="shortcuts-line"><dt>Go to a window tab</dt><dd><Keys press={['⌘', '1–8']} /></dd></div>
                            <div className="shortcuts-line"><dt>Go to the last window tab</dt><dd><Keys press={['⌘', '9']} /></dd></div>
                          </>}
                          <div className="shortcuts-line"><dt>Next window tab</dt><dd><Keys press={['⌃', cycle]} /></dd></div>
                          <div className="shortcuts-line"><dt>Previous window tab</dt><dd><Keys press={['⌃', '⇧', cycle]} /></dd></div>
                          <div className="shortcuts-line"><dt>Move the focused tab</dt><dd><Keys press={['⌥', '←']} /> <Keys press={['⌥', '→']} /></dd></div>
                          <div className="shortcuts-line"><dt>Actions for the focused item</dt><dd><Keys press={['⇧', 'F10']} /> <Keys press={['⌘', 'K']} /></dd></div>
                          <div className="shortcuts-line"><dt>Pin to sidebar or unpin</dt><dd><Keys press={['⌥', 'F']} /></dd></div>
                        </>
                      )}
                      {lines.some(({ does }) => does.some(({ id }) => id === 'chat-find')) && (
                        <div className="shortcuts-line"><dt>Recall a message in an empty field</dt><dd><Keys press={['↑', '↓']} /></dd></div>
                      )}
                      {hasIssue && lines.some(({ does }) => does.some(({ id }) => id === 'status')) && (
                        <div className="shortcuts-line"><dt>Snooze an open issue</dt><dd><Keys press={['H']} /></dd></div>
                      )}
                    </dl>
                  </section>
                ))}
            </div>
          ))}
        </div>
      </Scroller>
      {onGuide && (
        <footer className="shortcuts-guide">
          <Icon name="help" size={20} color="acc" />
          <div className="shortcuts-guide-words">
            <strong>Need help?</strong>
            <span>Read about this screen in the guide.</span>
          </div>
          <Button
            look="secondary"
            size="medium"
            onPress={() => {
              onClose()
              onGuide()
            }}
          >
            Open guide
            <Keys press={capsFor('guide')} silent />
          </Button>
        </footer>
      )}
    </Dialog>
  )
}
