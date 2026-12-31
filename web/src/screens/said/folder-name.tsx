import { Words } from '../../parts/long-words.tsx'
import type { NameFolder } from '../../wire/NameFolder.ts'
import { About } from './about.tsx'
import { asOneLine, partsOf } from './folders.ts'
import './folder-name.css'

// Anybody can have named these folders, and the files in them say names. So both stand on lines of
// their own, as they are, and never inside of a sentence of ours.

/** A whole path. Nothing of it is ever left out. It goes on in the next line behind a slash,
    and inside of a name only if that alone is longer than the line. It runs from the left to the
    right, whatever its folders are called, and each of them keeps its place. */
export function FolderPath({ children }: { children: string }) {
  return (
    <span className="folder-path" dir="ltr">
      {partsOf(children).map((part, i) => (
        <span key={i}><Words>{part}</Words></span>
      ))}
    </span>
  )
}

/** A name that a file says, or that of a folder alone. */
export function AsNamed({ children }: { children: string }) {
  return <bdi><Words>{asOneLine(children)}</Words></bdi>
}

/** The name and the folder as they were found, and what an answer counts for. */
export function FolderFacts({ folder: { name, folder, repo } }: { folder: NameFolder }) {
  return (
    <dl className="folder-facts">
      <div>
        <dt>Agent name in file</dt>
        <dd className="folder-facts-name"><AsNamed>{name}</AsNamed></dd>
      </div>
      <div>
        <dt>Folder</dt>
        <dd><FolderPath>{folder}</FolderPath></dd>
      </div>
      <div>
        <dt>Your answer applies to</dt>
        <dd>
          {repo === null ? 'This folder and subfolders without their own name file' : (
            <>
              This folder, all worktrees for this project, and their subfolders without a name file
              <About what="About worktrees">
                A Git worktree is another folder for the same project. It lets two agents work in parallel. Your answer applies there too if the file lists the same name.
              </About>
            </>
          )}
        </dd>
      </div>
    </dl>
  )
}
