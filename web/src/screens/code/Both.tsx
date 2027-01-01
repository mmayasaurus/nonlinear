import { InParts } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import type { CodeBuffer } from '../../wire/CodeBuffer.ts'

export type Choice = 'theirs' | 'yours' | 'both'
export type Choices = Partial<Record<number, Choice>>

export function chosen(buffer: CodeBuffer, choices: Choices) {
  let text = ''
  for (const [i, part] of buffer.places.entries()) {
    const choice = choices[i]
    if (!choice) return
    text += part.above
    if (choice === 'both') {
      let { theirs, yours } = part
      if (!text && (theirs.startsWith('\uFEFF') || yours.startsWith('\uFEFF'))) {
        text = '\uFEFF'
        theirs = theirs.replace(/^\uFEFF+/, '')
        yours = yours.replace(/^\uFEFF+/, '')
      }
      text += theirs
      if (theirs && yours && !/[\r\n]$/.test(theirs)) text += /\r\n?|\n/.exec(buffer.text)?.[0] ?? '\n'
      text += yours
    } else text += part[choice]
  }
  return text + buffer.tail
}

export function Both({ buffer, choices, onChoose }: {
  buffer: CodeBuffer
  choices: Choices
  onChoose: (choices: Choices) => void
}) {
  return <div className="code-both">
    <p>You both changed these lines. Choose what to keep in each place, then save.</p>
    {buffer.places.map(({ line, yours, theirs }, index) => (
      <section key={index} aria-label={`Line ${String(line)}`}>
        <div className="code-name">
          <strong className="code-title">Line {line}</strong>
          {(['theirs', 'yours', 'both'] as const).map((which) => (
            <Button key={which} size="snug" aria-pressed={choices[index] === which} look={choices[index] === which ? 'primary' : 'secondary'}
              onPress={() => { onChoose({ ...choices, [index]: which }) }}>
              {which === 'theirs' ? 'Take theirs' : which === 'yours' ? 'Take mine' : 'Take both'}
            </Button>
          ))}
        </div>
        <div className="code-each">
          <div><strong>On disk</strong>{theirs ? <InParts key={theirs} label="On disk" text={theirs} className="code-conflict-text" /> : <div><em>Removed</em></div>}</div>
          <div><strong>Yours</strong>{yours ? <InParts key={yours} label="Yours" text={yours} className="code-conflict-text" /> : <div><em>Removed</em></div>}</div>
        </div>
      </section>
    ))}
  </div>
}
