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
  current?: Pick<NewFolder, 'agents' | 'project' | 'hidden'> & { write?: boolean } & { revision?: number }
  onRemove?: () => Promise<void>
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

/** Adding a folder of the Mac: agents have no access at first. */
export function AddFolder({ choice: { name: given, path, notes }, projects, current, onRemove, docsHref, onChoose, onAdd, onCancel, off }: AddFolderProps) {
  const title = current ? 'Folder settings' : 'Add a folder'
  const [agents, setAgents] = useState<Agents>(current?.agents ?? 'no')
  const [project, setProject] = useState<number | null>(current?.project ?? null)
  const [write, setWrite] = useState(current?.write ?? false)
  const [hidden, setHidden] = useState(current?.hidden ?? false)
  const name = plainName(given)
  const [asked, setAsked] = useState(path)
  const [revision, setRevision] = useState(current?.revision)
  const [changed, setChanged] = useState(false)
  if (asked !== path || revision !== current?.revision) {
    // What was said of one folder says nothing about another.
    setAsked(path)
    setChanged(current !== undefined)
    setRevision(current?.revision)
    setAgents(current?.agents ?? 'no')
    setProject(current?.project ?? null)
    setHidden(current?.hidden ?? false)
    setWrite(current?.write ?? false)
  }
  const { send, stateOf } = useSending()
  // The folder comes in its place.
  const box = useGoesAway<HTMLDivElement>()
  const [adding, choosing, removing] = [stateOf('add'), stateOf('choose'), stateOf('remove')]
  return (
    <div ref={box} className="screen">
      <div className="screen-inside">
        <FolderHead steps={[{ name: 'Docs', href: docsHref }, { name: 'Folders' }, { name: title }]} />
        <Scroller label={title} className="folder-scroll">
          <div className="folder-column" data-narrow>
            <div className="folder-title">
              <span className="folder-title-mark"><Icon name="folder" size={24} /></span>
              <div>
                <h2><Words>{name}</Words></h2>
                <code><Words>{plainName(path)}</Words></code>
                {notes !== undefined && <small> · {counted(notes, 'note')}</small>}
              </div>
              {!current && <Button off={off} isPending={choosing.isSending} onPress={() => { send('choose', onChoose) }}>Choose another…</Button>}
            </div>
            {choosing.problem !== undefined && <Refused what="No other folder was chosen.">{choosing.problem}</Refused>}
            <div className="folder-agents">
              <Choices
                label="Nonlinear’s access to this folder"
                look="beside"
                value={write ? 'write' : 'read'}
                onChange={(choice) => {
                  setWrite(choice === 'write')
                  if (choice !== 'write' && agents === 'write') setAgents('read')
                }}
                choices={[
                  { id: 'read', name: 'Read only', note: 'Leave the files as they are.' },
                  { id: 'write', name: 'Read and write', note: 'Nonlinear can create, edit and rename text files and move them to your Mac’s Trash. It keeps earlier versions.' },
                ]}
              />
              {write && <small>When Nonlinear edits a file, it leaves a hidden copy beside it. After an hour, Nonlinear may remove the copy if it’s unchanged and no longer in use. Files that may contain passwords stay read-only.</small>}
            </div>
            {changed && <p role="alert">Folder settings changed in another window. Review the new settings before saving.</p>}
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
                    note: write ? 'Agents can edit existing text files and send what they read to their AI provider.' : 'Choose Read and write for Nonlinear first.',
                  },
                ]}
              />
              <small>Agents can’t read files that may contain passwords.</small>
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
                off={removing.isSending ? 'Removing the folder…' : off}
                isPending={adding.isSending}
                onPress={() => {
                  send('add', () => onAdd({ write, agents, agents_see_keys: false, project, hidden }))
                }}
              >
                {current ? 'Save changes' : 'Add this folder'}
              </Button>
              <Button look="quiet" onPress={onCancel}>Cancel</Button>
              <small>You can change all of this later.</small>
            </div>
            {onRemove && (
              <div className="folder-go">
                <Button off={adding.isSending ? 'Saving settings…' : off} isPending={removing.isSending} onPress={() => { send('remove', onRemove) }}>Remove from Docs</Button>
                <small>Your files will stay where they are on your Mac.</small>
              </div>
            )}
            {removing.problem !== undefined && <Refused what="Couldn’t remove the folder.">{removing.problem}</Refused>}
            {adding.problem !== undefined && <Refused what="Couldn’t save the folder settings.">{adding.problem}</Refused>}
          </div>
        </Scroller>
      </div>
    </div>
  )
}
