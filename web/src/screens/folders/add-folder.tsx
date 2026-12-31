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
              label="Allow Nonlinear to edit files?"
              look="beside"
              value={write ? 'write' : 'look'}
              onChange={(to) => {
                setWrite(to === 'write')
                // Nobody writes through Nonlinear where it may not write itself.
                if (to === 'look' && agents === 'write') setAgents('read')
              }}
              choices={[
                { id: 'look', name: 'Read only', note: 'You can read your notes here. Nonlinear won’t change files or keep copies.' },
                { id: 'write', name: 'Read and write', note: 'Nonlinear saves a copy before editing a file. You can always restore it.' },
              ]}
            />
            <div className="folder-agents">
              <Choices<Agents>
                label="Allow agents to access this folder?"
                look="beside"
                value={agents}
                onChange={setAgents}
                choices={[
                  { id: 'no', name: 'No', note: 'Agents can’t see this folder.' },
                  { id: 'read', name: 'Agents can read', note: 'Agents send what they read to their AI provider.' },
                  {
                    id: 'write', name: 'Agents can read and write', isDisabled: !write,
                    note: write ? 'Agents send what they read to their AI provider.' : 'Allow Nonlinear to edit files first.',
                  },
                ]}
              />
              {agents !== 'no' && (
                <div className="folder-keys-switch">
                  <Switch label="Include files that may contain passwords" isSelected={agentsSeeKeys} onChange={setAgentsSeeKeys} />
                  <small>Their contents also go to the agents’ AI provider.</small>
                </div>
              )}
            </div>
            <Fold name="More options" count={2} about="Project and hidden file settings are optional.">
              <div className="folder-option">
                <span>Project</span>
                <Picker<string | number>
                  label="Project"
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
                  <small>Some hidden files control how other programs work.</small>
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
