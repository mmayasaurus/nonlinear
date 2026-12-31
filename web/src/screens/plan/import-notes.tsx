import { useRef, useState } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useSend, useStore } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { isBusy, modelOf, whyNoSending, type ChatProps } from './from-chats.ts'
import { intoLine, NOTES } from './words.ts'

// MAX_TEXT in wire/call.rs. Drafts and chat messages count Unicode characters.
const MAX_TEXT = 2_000_000
const tooLong = 'These notes are too long for one message. Add a shorter section at a time.'

function fits(text: string) {
  let count = text.length
  // A surrogate pair takes two places in the string but counts once.
  if (count > MAX_TEXT) {
    for (const letter of text) count -= letter.length - 1
  }
  return count <= MAX_TEXT
}

/** Notes have their own draft. A half-written question and files waiting in the chat stay there. */
export function ImportNotes({ project, chat, writing }: { project: ProjectView; chat: ChatProps; writing: Drafting }) {
  const store = useStore()
  const sending = useSend()
  const [opened, show] = useState(false)
  const [reading, read] = useState(false)
  const [problem, tell] = useState<string>()
  const button = useRef<HTMLButtonElement>(null)
  const notes = textOf(writing, NOTES)
  const { page, models, more, companyKeys, off } = chat
  const model = modelOf(page.chat, models)
  const waits = off ?? whyNoSending(page, model && more?.[model.id], companyKeys)
    ?? (isBusy(page.chat) ? 'Wait for the current answer to finish.' : undefined)
  const add = (file: File) => {
    // At most four UTF-8 bytes per character and an optional byte order mark.
    if (file.size > 4 * MAX_TEXT + 3) {
      tell(tooLong)
      return
    }
    const data = store.whichData()
    tell(undefined)
    read(true)
    file.text().then((words) => {
      read(false)
      if (store.whichData() !== data) return
      if (words.includes('\0')) {
        tell('Choose a plain text file or paste the notes here.')
        return
      }
      const current = store.drafts(`project-${String(project.id)}`)
      const combined = intoLine(textOf(current, NOTES), words)
      if (!fits(combined)) {
        tell(tooLong)
        return
      }
      writing.write(NOTES, combined)
      sending.changed()
    }).catch(() => {
      read(false)
      tell('Couldn’t read that file. Try another text file or paste the notes here.')
    })
  }
  const send = () => {
    sending.send({ window: { chats: { say: { chat: page.chat.id, words: notes, purpose: 'notes', files: [] } } } }, () => {
      writing.putAway(NOTES, notes)
      show(false)
    })
  }
  const canClose = !reading && !sending.isSaving
  return (
    <>
      <Button ref={button} icon="list" onPress={() => { show(true) }}>{notes ? 'Resume notes…' : 'Turn notes into issues…'}</Button>
      {opened && (
        <Dialog
          isOpen
          title="Turn notes into issues"
          sub="Review the suggested issues and edit their titles before you create them."
          width={600}
          onClose={() => { if (canClose) show(false) }}
          returnTo={() => button.current}
          actions={
            <>
              <Button isDisabled={!canClose} onPress={() => { show(false) }}>Not now</Button>
              <Button look="primary" off={waits} isPending={sending.isSaving} isDisabled={reading || !notes.trim()} onPress={send}>Suggest issues</Button>
            </>
          }
        >
          <div className="lead-set">
            <Field
              label="Notes"
              lines={8}
              value={notes}
              onChange={(text) => { sending.changed(); tell(undefined); writing.write(NOTES, text) }}
            />
            <FileTrigger acceptedFileTypes={['.txt', 'text/plain']} onSelect={(files) => { if (files?.[0]) add(files[0]) }}>
              <Button icon="clip" isPending={reading} isDisabled={sending.isSaving}>Add a text file…</Button>
            </FileTrigger>
            <p>The notes will go to <Words>{page.chat.model}</Words> in this project’s chat.{'key' in page.chat.place && ' This uses an API key and may cost money.'}</p>
            <Refused what="Notes not sent." isKept>{problem ?? sending.refused}</Refused>
          </div>
        </Dialog>
      )}
    </>
  )
}
