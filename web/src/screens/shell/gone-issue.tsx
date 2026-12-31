import { useLayoutEffect, useRef, useState } from 'react'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useAnswer, useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import { placeInWords } from '../issue/gone.ts'
import { whoName } from '../issues/words.tsx'
import { Head } from './head.tsx'
import { useUndoing } from './undoing.tsx'

interface GoneIssueProps {
  id: string
  current: string
  /** Why it isn't there, as the server says it: "TST-14 is in Trash." */
  says: string
  /** Where the window begins, and what that is called. */
  home: { address: string; name: string } | undefined
}

/** What stands in the place of an issue that has none: it is in the trash, was removed for good, or
    never was. One in the trash can be put back from here. Whatever somebody was writing for it is
    still a draft, and no page shows its fields, so it stands here. */
export function GoneIssue({ id, current, says, home }: GoneIssueProps) {
  const store = useStore()
  const undoing = useUndoing()
  const off = useNotNow()
  const { answer: trash } = useAnswer({ window: 'trash' }, { parts: ['trash'] })
  // The server names it as it was called last, and that can be another ID than the one asked for.
  const item = trash?.items.find((one) => one.kind === 'issue' && one.id === current)
  const writing = useDrafts(id)
  const isWriting = Object.values(writing.drafts).some(({ text }) => text.trim() !== '')
  const [isGoing, setGoing] = useState(false)
  /** The call that puts it back. A no to it is said here, and not a second time. */
  const call = useRef<number>(undefined)
  useLayoutEffect(() => store.showsItself(({ first, needsYou }) => needsYou && first === call.current), [store])
  const putBack = (it: string) => {
    setGoing(true)
    const { key, answer } = store.send({ owner: { put_back: [{ kind: 'issue', id: it }] } }, (back) => {
      undoing.noted(back?.events ?? [], [it])
    })
    undoing.sent(answer)
    call.current = key
    answer.then(
      () => {
        // Its page stands here again by itself.
        setGoing(false)
      },
      (why: unknown) => {
        setGoing(false)
        store.unsaved().find((one) => one.first === key && one.needsYou)?.drop()
        toast({ text: `Couldn’t restore ${it}.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
      },
    )
  }
  const toHome = home && <Button look={item ? 'secondary' : 'primary'} href={home.address}>{`Go to ${home.name}`}</Button>
  return (
    <>
      <Head title="Nothing here" />
      <div className="nowhere nowhere-issue">
        <Empty
          icon={item ? 'trash' : 'search'}
          title={says.replace(/\.$/, '')}
          actions={
            <>
              {item && <Button look="primary" icon="undo" off={off} isPending={isGoing} onPress={() => { putBack(item.id) }}>Restore</Button>}
              {toHome}
            </>
          }
        >
          {item && <>{whoName(item.by)} put it there, <Ago at={item.at} />. </>}
          {isWriting && 'Your text is saved as a draft.'}
        </Empty>
        <YouWereWriting {...writing} gone={placeInWords} />
      </div>
    </>
  )
}
