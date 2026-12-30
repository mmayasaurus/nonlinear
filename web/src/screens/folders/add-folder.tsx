import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import '../panes/panes.css'
import { plainName } from '../files/kinds.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import { Fold } from './fold.tsx'
import { FolderHead } from './head.tsx'
import type { Agents, FolderChoice, NewFolder } from './made-of.ts'
import './folders.css'

export interface AddFolderProps {
  /** What was picked in the Mac's own window. */
  choice: FolderChoice
  projects: readonly Pick<ProjectView, 'id' | 'name'>[]
  docsHref: string
  /** Opens the Mac's window again. It ends once that is closed, whatever was picked. */
  onChoose: () => Promise<void>
  /** Adds it. For more than looking, the Mac asks the owner first. */
  onAdd: (folder: NewFolder) => Promise<void>
  onCancel: () => void
  off?: string | undefined
}

const ALL = 'all'

/** Adding a folder of the Mac: two questions, and "no" is chosen for both. */
export function AddFolder({ choice: { name: given, path, notes }, projects, docsHref, onChoose, onAdd, onCancel, off }: AddFolderProps) {
  const [write, setWrite] = useState(false)
  const [agents, setAgents] = useState<Agents>('no')
  const [agentsSeeKeys, setAgentsSeeKeys] = useState(false)
  const [project, setProject] = useState<number | null>(null)
  const [hidden, setHidden] = useState(false)
  const name = plainName(given)
  const [asked, setAsked] = useState(path)
  if (asked !== path) {
    // What was said of one folder says nothing about another.
    setAsked(path)
    setWrite(false)
    setAgents('no')
    setAgentsSeeKeys(false)
    setProject(null)
    setHidden(false)
  }
  const { send, stateOf } = useSending()
  // The folder comes in its place.
  const box = useGoesAway<HTMLDivElement>()
  const [adding, choosing] = [stateOf('add'), stateOf('choose')]
  return (
    <div ref={box} className="screen">
      <div className="screen-inside">
        <FolderHead steps={[{ name: 'Docs', href: docsHref }, { name: 'Folders' }, { name: 'Add a folder' }]} />
        <Scroller label="Add a folder" className="folder-scroll">
          <div className="folder-column" data-narrow>
            <div className="folder-title">
              <span className="folder-title-mark"><Icon name="folder" size={24} /></span>
              <div>
                <h2><Words>{name}</Words></h2>
                <code><Words>{plainName(path)}</Words></code>
                <small> · {counted(notes, 'note')}</small>
              </div>
              <Button off={off} isPending={choosing.isSending} onPress={() => { send('choose', onChoose) }}>Choose another…</Button>
            </div>
            {choosing.problem !== undefined && <Refused what="No other folder was chosen.">{choosing.problem}</Refused>}
            <Choices<'look' | 'write'>
              label="May Nonlinear write here?"
              look="beside"
              value={write ? 'write' : 'look'}
              onChange={(to) => {
                setWrite(to === 'write')
                // Nobody writes through Nonlinear where it may not write itself.
                if (to === 'look' && agents === 'write') setAgents('read')
              }}
              choices={[
                { id: 'look', name: 'Only look', note: 'You read your notes here. No file is changed, and Nonlinear keeps no copy.' },
                { id: 'write', name: 'Read and write', note: 'Before a file is changed, Nonlinear keeps it as it was. You can always put it back.' },
              ]}
            />
            <div className="folder-agents">
              <Choices<Agents>
                label="May agents see it?"
                look="beside"
                value={agents}
                onChange={setAgents}
                choices={[
                  { id: 'no', name: 'No', note: 'For an agent, this folder isn’t there.' },
                  { id: 'read', name: 'They can read it', note: 'What an agent reads goes to the company behind it.' },
                  {
                    id: 'write', name: 'They can read and write', isDisabled: !write,
                    note: write ? 'What an agent reads goes to the company behind it.' : 'First let Nonlinear write here.',
                  },
                ]}
              />
              {agents !== 'no' && (
                <div className="folder-keys-switch">
                  <Switch label="They see files that may hold passwords, too" isSelected={agentsSeeKeys} onChange={setAgentsSeeKeys} />
                  <small>What is in there goes to their company, too.</small>
                </div>
              )}
            </div>
            <Fold name="More options" count={2} about="Which project it belongs to, and hidden files. You don’t need these.">
              <div className="folder-option">
                <span>Which project it belongs to</span>
                <Picker<string | number>
                  label="Which project it belongs to"
                  none="All projects"
                  caret
                  value={project ?? ALL}
                  choices={[{ id: ALL, name: 'All projects' }, ...projects]}
                  onChange={(to) => {
                    setProject(typeof to === 'number' ? to : null)
                  }}
                />
              </div>
              <div className="folder-option">
                <span>
                  Hidden files
                  <small>Some of them steer other programs.</small>
                </span>
                <Switch label="Show hidden files" isSelected={hidden} onChange={setHidden}>{hidden ? 'Show' : 'Hide'}</Switch>
              </div>
            </Fold>
            <div className="folder-go">
              <Button
                look="primary"
                off={off}
                isPending={adding.isSending}
                onPress={() => {
                  send('add', () => onAdd({ write, agents, agents_see_keys: agents !== 'no' && agentsSeeKeys, project, hidden }))
                }}
              >
                Add this folder
              </Button>
              <Button look="quiet" onPress={onCancel}>Cancel</Button>
              <small>You can change all of this later.</small>
            </div>
            {adding.problem !== undefined && <Refused what="The folder wasn’t added.">{adding.problem}</Refused>}
          </div>
        </Scroller>
      </div>
    </div>
  )
}
