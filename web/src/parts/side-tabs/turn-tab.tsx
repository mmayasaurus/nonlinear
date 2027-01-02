import { useState } from 'react'
import { useAnswer } from '../../store/hooks.tsx'
import { OpenFile } from '../../screens/code/code.tsx'
import { Empty } from '../empty.tsx'

const BY_CHATS = { parts: ['chats'] as const }

/** One file before and after a reply, from the copies that were kept then. Nothing is read from
    the folder, so it shows the same when somebody has changed the file since. */
export function LiveTurnTab({ chat, said, path }: { chat: number; said: number; path: string }) {
  const { answer: file, problem } = useAnswer({ window: { chats: { turn_file: { chat, said, path } } } }, BY_CHATS)
  const [side, setSide] = useState<'one' | 'two'>('one')
  if (file?.kind === 'hidden') {
    return <Empty icon="key" title="This file may hold passwords">Only its name is shown here.</Empty>
  }
  return (
    <OpenFile
      change={{ path, was: null, how: 'changed', at: null }}
      heading={undefined}
      summary={undefined}
      writer={undefined}
      comparedWith="Before this reply"
      file={file}
      problem={problem}
      isShowing={false}
      tries={0}
      onShow={() => undefined}
      side={side}
      onSide={setSide}
      quiet
      forceUnified
    />
  )
}
