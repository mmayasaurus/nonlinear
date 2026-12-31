import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import type { UnsavedOp } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NameFolder } from '../../wire/NameFolder.ts'
import type { NameFolders } from '../../wire/NameFolders.ts'
import type { FromStore } from '../panes/store.ts'
import { WhatIsSaved } from '../preferences/head.tsx'
import { About } from '../said/about.tsx'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { askingOnItsWay, asOneLine, folderOnItsWay, savedFolders, sayElsewhere, sayFolders, sayTurnedElsewhere, useFolderAnswer, useSaidElsewhere } from '../said/folders.ts'
import { CrewScreen } from './head.tsx'
import { crewPages } from './settings-search.ts'
import './folders.css'

export interface FoldersPageProps extends Pick<FromStore, 'useSend'> {
  /** Everything that isn't saved, as the store has it. */
  useUnsaved: () => readonly UnsavedOp[]
  /** What the server says: every folder that was asked about, and whether new ones are. */
  now: NameFolders
  /** For their faces, those of who is retired too. */
  crew: readonly Pick<CrewView, 'name' | 'portrait'>[]
  /** Whether the question about this folder is open. One without an answer can be closed: the owner
      turned the question off, and nobody has started there since they turned it on again. */
  isOpen: (folder: NameFolder) => boolean
  /** Where that question is, under "Waiting on you". */
  questionHref: (folder: NameFolder) => string | undefined
  /** The page of the crew, which this one stands behind. */
  crewHref: string
  off?: string | undefined
}

/** "Names in folders": whether the owner is asked about new folders, and what they said to each. */
export function FoldersPage({ now, crew, isOpen, questionHref, crewHref, off, useSend, useUnsaved }: FoldersPageProps) {
  const lines = useNextLine()
  return (
    <CrewScreen page="folders" behindHref={crewHref} action={<WhatIsSaved saving={savedFolders(useUnsaved())} />}>
      <Scroller label={crewPages.folders} className="folders">
        <div className="folders-inside">
          <p className="folders-intro">A file can name one of your agents. You decide which folders can use that name.</p>
          <Asking {...{ useSend, useUnsaved, off }} on={now.ask} />
          {now.folders.length === 0 ? (
            <div className="folders-none">
              <Empty icon="folder" title="No folders yet">
                Folders appear here when Nonlinear asks about them. You can change your answers here.
              </Empty>
            </div>
          ) : (
            <section data-setting="folders" aria-label="Folders">
              <div className="folders-head">
                <h2>Folders</h2>
                <span aria-hidden="true">Is this your agent?</span>
              </div>
              <ul className="folders-list" ref={lines}>
                {now.folders.map((folder) => (
                  <Folder
                    key={folder.id}
                    {...{ folder, useSend, useUnsaved, off }}
                    face={crew.find(({ name }) => name === folder.name)?.portrait}
                    asks={now.ask}
                    isOpen={isOpen(folder)}
                    href={questionHref(folder)}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      </Scroller>
    </CrewScreen>
  )
}

type Sends = Pick<FoldersPageProps, 'useSend' | 'useUnsaved' | 'off'>

// What was chosen here stands in the store's list of what isn't saved until the server's answer is
// here that has it. After that only what the server says counts: it is newer, whatever it is.

function Asking({ on, off, useSend, useUnsaved }: Sends & { on: boolean }) {
  const { send, isSaving, refused } = useSend()
  const going = askingOnItsWay(useUnsaved())
  const elsewhere = sayTurnedElsewhere(useSaidElsewhere(on, going), on)
  const isBusy = isSaving || going !== undefined
  const name = 'Ask once per new folder'
  return (
    <section className="folders-ask" data-setting="ask-about-folders" aria-label={name}>
      <div className="folders-ask-line">
        <h2>
          {name}
          <About what="Why you are asked about a new folder">
            A project from someone else may include a file naming one of your agents. With this setting on, you confirm each name before it takes effect. Turn it off to accept names immediately. Previous “No” answers still apply.
          </About>
        </h2>
        <Switch
          label={name}
          isSelected={going ?? on}
          onChange={(to) => {
            if (isBusy) return
            send({ window: { ask_about_folders: { on: to } } })
          }}
          off={off}
        >
          {/* Its name is the heading at the left. */ ''}
        </Switch>
      </div>
      <p className="folders-elsewhere" role="status">{elsewhere}</p>
      <Refused what="Not saved.">{refused}</Refused>
    </section>
  )
}

interface FolderProps extends Sends {
  folder: NameFolder
  face: string | null | undefined
  /** Whether new folders are asked about. */
  asks: boolean
  isOpen: boolean
  href: string | undefined
}

/** One folder with its answer. The switch at the right is the way to the other answer, and one
    press is enough. */
function Folder({ folder, face, asks, isOpen, href, off, useSend, useUnsaved }: FolderProps) {
  const { id, name, folder: path, repo, counts, asked_at, answered_at } = folder
  const { say, isSaving, refused, what } = useFolderAnswer(folder, useSend)
  const going = folderOnItsWay(useUnsaved(), folder)
  const isBusy = isSaving || going !== undefined
  const said = going ?? counts
  const elsewhere = sayElsewhere(useSaidElsewhere<boolean | null>(counts, going), counts)
  const about: ReactNode[] = []
  // What the question says too, in short: the folder itself stands right above it.
  about.push(repo === null ? 'And folders inside without such a file' : 'And its worktrees, and folders inside without such a file')
  if (isBusy) about.push('Saving…')
  else if (counts !== null) about.push(<>You answered <When at={answered_at ?? asked_at} form="at" /></>)
  else if (isOpen) {
    about.push(<>Asked <Ago at={asked_at} /></>)
    about.push(href === undefined ? 'Waiting on you' : <TextLink look="words" href={href}>Waiting on you</TextLink>)
  } else about.push(asks ? 'Not answered. You are asked again when an agent starts there' : 'Not answered, so the name counts there')
  return (
    <li data-key={id}>
      <span className="folders-face"><Portrait name={asOneLine(name)} face={face} size={30} silent /></span>
      <div className="folders-words">
        <strong><AsNamed>{name}</AsNamed></strong>
        <FolderPath>{path}</FolderPath>
        <p className="folders-about">
          {about.map((one, i) => <span key={i}>{i > 0 && ' · '}{one}</span>)}
        </p>
        <p className="folders-elsewhere" role="status">{refused === undefined && elsewhere}</p>
        <Refused what={what}>{refused}</Refused>
      </div>
      <Segments
        // First the question, and then what it is about: neither the name nor the folder is ever in a sentence of ours.
        label={`Is that them? ${asOneLine(name)}, ${asOneLine(path)}`}
        choices={[{ id: 'yes', name: 'Yes' }, { id: 'no', name: 'No' }]}
        value={said === null ? null : said ? 'yes' : 'no'}
        onChange={(to) => {
          if (isBusy) return
          say(to === 'yes')
        }}
        off={off}
      />
    </li>
  )
}

export interface FoldersCardProps {
  /** Whether new folders are asked about. */
  ask: boolean
  /** How many were asked about. */
  folders: number
  /** How many of those questions are open. */
  waiting: number
  href: string
}

/** On the page of the crew: how it stands with the folders, and the way there. */
export function FoldersCard({ ask, folders, waiting, href }: FoldersCardProps) {
  return (
    <section className="folders-card" aria-label={crewPages.folders}>
      <Icon name="folder" size={19} color="acc" />
      <h2>{crewPages.folders}</h2>
      <p>{sayFolders({ ask, folders, waiting })}</p>
      <Button href={href}>Manage folders…</Button>
    </section>
  )
}
