import { toast } from '../parts/toast.tsx'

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
