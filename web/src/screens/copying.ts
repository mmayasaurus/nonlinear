import { toast } from '../parts/toast.tsx'
import { addressOf } from './shell/screen.ts'

/** These two need only the numbers. A pasted list has one issue per line. */
export function issueCopies(ids: readonly string[]) {
  const many = ids.length > 1
  return [
    {
      id: `link of ${ids.join(' ')}`, words: many ? 'Copy links' : 'Copy link', icon: 'link' as const,
      onDo: () => { copyLater(many ? 'issue links' : 'the issue link', Promise.resolve(ids.map((issue) => addressOf('/issue/:issue', { issue })).join('\n'))) },
    },
    {
      id: `number of ${ids.join(' ')}`, words: many ? 'Copy issue IDs' : 'Copy issue ID', icon: 'number' as const,
      onDo: () => { copyLater(many ? 'issue IDs' : 'the issue ID', Promise.resolve(ids.join('\n'))) },
    },
  ]
}

/** Copies a text that has to be asked for first. WebKit only lets a page write to the clipboard
    in the moment of a press. So the clipboard is given a promise of the words then, and not the
    words later. `what` begins the sentence that says it: "TST-14". */
export function copyLater(what: string, text: Promise<string>) {
  const blob = text.then((words) => new Blob([words], { type: 'text/plain' }))
  navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]).then(
    () => {
      toast({ text: `Copied ${what}.` })
    },
    () => {
      // The clipboard only says that it got nothing. Why, the words themselves know.
      text.then(
        () => {
          toast({ text: `Couldn’t copy ${what}.`, note: 'This window couldn’t access the clipboard. Click in the window and try again.', wrong: true })
        },
        (why: unknown) => {
          toast({ text: `${what} wasn’t copied.`, note: why instanceof Error ? why.message : String(why), wrong: true })
        },
      )
    },
  )
}
