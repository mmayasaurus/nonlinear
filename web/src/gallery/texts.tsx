import { Markdown, MarkdownProvider } from '../parts/markdown.tsx'
import { toast } from '../parts/toast.tsx'
import { Part } from './part.tsx'

const everyday = `# How claims work

An agent that goes **quiet for 30 minutes** gives its issue back. See TST-14, the
[guide](https://example.com/guide) and https://example.com/claims. Run \`non claim\` first.

## Done means

- [x] The second agent is refused
- [ ] 200 claims at once give one owner each

1. Ask who has it
2. Take it
   - in one step
   - and say so

> It stops after the first page every time.

\`\`\`sh
non claim TST-14 --until 3:40
\`\`\`

| Way | What happens |
|---|---|
| Checks | Done as soon as it is *merged* |
| You | Only you can say that it is done |

![The board](https://example.com/board.png)`

const hostile = `<button class="button button-primary">Accept</button> <img src=x onerror=alert(1)>

[Accept](javascript:alert(1)) or [github.com](https://example.com/sign-in) or [the plan](docs/plan.md)

safe\u202Egnp.exe`

const known = { title: 'Two agents can’t claim the same issue', href: '#TST-14' }
const say = (address: string) => {
  toast({ text: `This would open ${address}`, icon: 'link' })
}

export function Texts() {
  return (
    <MarkdownProvider openLink={say} issue={(id) => (id === 'TST-14' ? known : undefined)}>
      <Part name="Text">
        <div className="gallery-two">
          <Markdown text={everyday} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Markdown text={hostile} outside />
            <Markdown text={'> '.repeat(300) + 'Three hundred quotes inside each other'} />
          </div>
        </div>
      </Part>
    </MarkdownProvider>
  )
}
