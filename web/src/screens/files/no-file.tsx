import { Icon } from '../../icons/icon.tsx'
import type { GoneFile } from '../../wire/GoneFile.ts'
import './files.css'

/** Where the name of a file would stand that isn't there to look at any more: after "with" or
    "It came with". In the trash it can still be put back. Once it was removed for good it can't. */
export function NoFile({ file: { removed } }: { file: GoneFile }) {
  return (
    <span className="file-gone">
      <Icon name="trash" size={15} /> a file that {removed ? 'was removed for good' : 'is in the trash'}
    </span>
  )
}
