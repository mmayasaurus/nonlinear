import { IconButton } from './button.tsx'
import { copyHere } from './copy.ts'
import { AllOff } from './off.tsx'
import { mayHoldPasswords } from './side-tabs/code-quote.ts'
import { toast } from './toast.tsx'

/** Copy only the displayed explanation. A refusal may contain quoted input. */
export function CopyError({ message }: { message: () => string }) {
  return (
    <AllOff value={undefined}>
      <IconButton icon="docs" size={26} label="Copy error" onPress={() => {
        const text = message()
        if (mayHoldPasswords('', text) || /(?:bearer\s+|(?:password|token|authorization|cookie|secret|key|sign[- ]?in)\s*[:=]|\S+@\S+\.\S+|https?:\/\/\S+[?#@]|[a-z0-9_+-]{32,}|(?:password|token|secret|key)\s+(?=\S*\d)\S{6,})/i.test(text)) {
          toast({ text: 'This message may contain sign-in details.', note: 'Select just the part you want to copy.', wrong: true })
          return
        }
        copyText(text)
      }} />
    </AllOff>
  )
}

export function copyText(text: string) {
  copyHere(text).then(
    () => toast({ text: 'Copied', icon: 'check' }),
    () => toast({ text: 'It couldn’t be copied', note: 'Mark the words with the pointer, and press ⌘C.', wrong: true }),
  )
}
