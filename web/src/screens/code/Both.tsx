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
      text += part.theirs
      if (part.theirs && part.yours && !/[\r\n]$/.test(part.theirs)) text += /\r\n?|\n/.exec(buffer.text)?.[0] ?? '\n'
      // Both first lines can carry the file's byte order mark.
      text += part.line === 1 && part.theirs.startsWith('\uFEFF') ? part.yours.replace(/^\uFEFF/, '') : part.yours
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
          <div><strong>On disk</strong><pre>{theirs || <em>Removed</em>}</pre></div>
          <div><strong>Yours</strong><pre>{yours || <em>Removed</em>}</pre></div>
        </div>
      </section>
    ))}
  </div>
}
