import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import { Since, whoIs } from './said.tsx'
import './files.css'

interface ProofInTrashProps {
  /** A line of "done means" that is met. Its file is in the trash. */
  line: DoneMeans
  /** Takes the file out of the trash again. */
  onPutBack: () => void
  off?: string | undefined
}

/** A line of "done means" whose proof is in the trash. It stays met, and says so. */
export function ProofInTrash({ line, onPutBack, off }: ProofInTrashProps) {
  return (
    <li className="proof-gone">
      <StatusMark kind="done" size={20} name="Shown to work" />
      <div>
        <strong><Words>{line.text}</Words></strong>
        <p>
          Shown{line.by !== null && ` by ${whoIs(line.by)}`}
          {line.met_at !== null && <>, <Since at={line.met_at} /></>}, with{' '}
          <span><Icon name="trash" size={15} /> a file that is in the trash</span>
        </p>
      </div>
      <Button size="small" icon="undo" off={off} label={`Put it back: the file that shows “${line.text}”`} onPress={onPutBack}>Put it back</Button>
    </li>
  )
}
