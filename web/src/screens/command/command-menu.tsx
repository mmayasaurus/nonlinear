import { useState } from 'react'
import { Flag, flagKind, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { capsFor } from '../../keys.ts'
import { Button, Lead } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Found } from '../../parts/found.tsx'
import { Keys } from '../../parts/keys.tsx'
import { MenuItem, MenuLines, MenuSection } from '../../parts/menu.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { hasWords, type Command, type CommandGroup } from './commands.tsx'
import { useSteadyPress } from './steady-press.ts'
import './command-menu.css'

export interface CommandMenuProps {
  isOpen: boolean
  onClose: () => void
  /** What this screen can do first, then what every screen can: `onIssue`, `anywhere`. */
  groups: readonly CommandGroup[]
  /** What is typed, each time it changes, and '' when it opens. */
  onSearch: (typed: string) => void
  /** The issues that were found, and for which words. Those for other words are shown only
      as far as they fit what is typed now. */
  found: { words: string; issues: readonly IssueRow[] }
  crew: readonly CrewView[]
  onOpenIssue: (id: string) => void
  onSearchEverything: (words: string) => void
  onNewIssue: (title: string) => void
  onShortcuts: () => void
}

const ISSUE = 'issue '

/** Do something, or find an issue. */
export function CommandMenu({
  isOpen, onClose, groups, onSearch, found, crew, onOpenIssue, onSearchEverything, onNewIssue, onShortcuts,
}: CommandMenuProps) {
  const [typed, setTyped] = useState('')
  const words = typed.trim()
  const fits = ({ id, title }: IssueRow) => hasWords(`${id} ${title}`, words)
  const issues = words === '' ? [] : found.words.trim() === words ? found.issues : found.issues.filter(fits)
  const shown = groups
    .map(({ title: name, commands }) => ({ name, commands: commands.filter((one) => hasWords(one.words, words)) }))
    .filter(({ commands }) => commands.length > 0)
  const more: Command[] =
    words === ''
      ? []
      : [
          {
            id: 'search-everything', words: `Search everything for “${words}”`, icon: 'search',
            onDo: () => {
              onSearchEverything(words)
            },
          },
          {
            id: 'new-called', words: `New issue called “${words}”`, icon: 'write',
            onDo: () => {
              onNewIssue(words)
            },
          },
        ]

  /** What a line does, if it is there now and not off. */
  const does = (id: string): (() => void) | undefined => {
    const issue = issues.find((one) => ISSUE + one.id === id)
    if (issue) {
      return () => {
        onOpenIssue(issue.id)
      }
    }
    const command = [...shown.flatMap(({ commands }) => commands), ...more].find((one) => one.id === id)
    return command?.off === undefined ? command?.onDo : undefined
  }
  const act = (id: string) => {
    const doIt = does(id)
    if (!doIt) return
    // First: what it does may open something else.
    onClose()
    doIt()
  }
  const { around, mayDo } = useSteadyPress((id) => does(id) !== undefined, act)
  const choose = (id: string) => () => {
    if (mayDo(id)) act(id)
  }

  return (
    <Dialog label="Command menu" width={620} isOpen={isOpen} onClose={onClose} close={null}>
      <div className="command" {...around}>
        <MenuLines
          label="Commands"
          search="Find an issue, or say what to do"
          searchNote={<Keys press={['Esc']} />}
          filter={false}
          onSearch={(now) => {
            setTyped(now)
            onSearch(now)
          }}
          // `act` closes it. A line that may not do anything leaves it open.
          onClose={() => undefined}
          foot={
            <div className="command-foot">
              <span>
                <Keys press={['↑', '↓']} /> Choose
              </span>
              <span>
                <Keys press={['Enter']} /> Do it
              </span>
              <Button
                look="quiet"
                size="small"
                icon={<Keys press={capsFor('shortcuts')} />}
                onPress={() => {
                  onClose()
                  onShortcuts()
                }}
              >
                All shortcuts
              </Button>
            </div>
          }
        >
          {/* These are here at once, and the issues only after a moment. So they stand first,
              and nothing moves when the issues come but what is below them. */}
          {shown.map(({ name, commands }) => (
            <MenuSection key={name} title={name}>
              {commands.map((one) => (
                <MenuItem
                  key={one.id}
                  id={one.id}
                  text={one.words}
                  icon={<span className="command-lead"><Lead icon={one.icon} size={17} /></span>}
                  off={one.off}
                  right={one.caps && <Keys press={one.caps} />}
                  onAction={choose(one.id)}
                >
                  <Found words={words}>{one.words}</Found>
                </MenuItem>
              ))}
            </MenuSection>
          ))}
          {issues.length > 0 && (
            <MenuSection title="Issues">
              {issues.map((issue) => (
                <MenuItem
                  key={issue.id}
                  id={ISSUE + issue.id}
                  text={`${issue.id} ${issue.title}`}
                  icon={
                    <span className="command-lead">
                      <StatusMark kind={issue.status_kind} size={17} />
                    </span>
                  }
                  right={<About issue={issue} crew={crew} />}
                  onAction={choose(ISSUE + issue.id)}
                >
                  <span className="command-id">
                    <Found words={words}>{issue.id}</Found>
                  </span>
                  <Found words={words}>{issue.title}</Found>
                </MenuItem>
              ))}
            </MenuSection>
          )}
          {more.length > 0 && (
            <MenuSection title="Not there?">
              {more.map((one) => (
                <MenuItem
                  key={one.id}
                  id={one.id}
                  text={one.words}
                  icon={<span className="command-lead"><Lead icon={one.icon} size={17} /></span>}
                  right={one.id === 'search-everything' ? 'Comments, files, shared brain' : undefined}
                  onAction={choose(one.id)}
                >
                  {one.words}
                </MenuItem>
              ))}
            </MenuSection>
          )}
        </MenuLines>
      </div>
    </Dialog>
  )
}

/** The first flag, and who has it. */
function About({ issue: { flags: [flag], claim }, crew }: { issue: IssueRow; crew: readonly CrewView[] }) {
  return (
    <>
      {flag !== undefined && <Flag kind={flagKind(flag)} />}
      {claim && <Portrait name={claim.crew} face={crew.find(({ name }) => name === claim.crew)?.portrait} size={20} />}
    </>
  )
}
