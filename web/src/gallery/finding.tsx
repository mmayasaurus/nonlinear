import { useEffect, useState } from 'react'
import { FlagMark, StatusMark } from '../icons/marks.tsx'
import { Portrait } from '../icons/portraits.tsx'
import { Button } from '../parts/button.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Found } from '../parts/found.tsx'
import { Keys } from '../parts/keys.tsx'
import { TextLink } from '../parts/link.tsx'
import { Menu, MenuItem, MenuLines, MenuSection } from '../parts/menu.tsx'
import { Picker, type PickerChoice } from '../parts/picker.tsx'
import { toast } from '../parts/toast.tsx'
import { Part, Row } from './part.tsx'

const issues = [
  { id: 'TST-17', title: 'Claims expire when an agent goes quiet', kind: 'todo' },
  { id: 'TST-20', title: 'Say why a claim ended', kind: 'needs_check' },
  { id: 'TST-29', title: 'End a claim with a handoff', kind: 'done' },
  { id: 'TST-30', title: 'Keep a claim while files change', kind: 'done', tied: true },
  { id: 'TST-34', title: 'Match labels and people to ours', kind: 'progress' },
] as const

/** As the server would: by number or words, and after a moment. */
function useIssues(typed: string) {
  const [found, setFound] = useState<{ typed: string; issues: (typeof issues)[number][] }>({ typed: '', issues: [] })
  useEffect(() => {
    const timer = setTimeout(() => {
      const word = typed.trim().toLowerCase()
      const has = ({ id, title }: (typeof issues)[number]) => `${id} ${title}`.toLowerCase().includes(word)
      setFound({ typed, issues: issues.filter(has) })
    }, 150)
    return () => {
      clearTimeout(timer)
    }
  }, [typed])
  return { issues: found.issues, isSearching: found.typed !== typed }
}

const people: PickerChoice<string>[] = [
  { id: 'a', name: 'agent-a', right: 'Working on TST-14', icon: <Portrait name="agent-a" size={22} silent /> },
  { id: 'b', name: 'agent-b', right: 'Not on shift', isDisabled: true, icon: <Portrait name="agent-b" size={22} silent /> },
]

/** What the server finds, and what stands below a list. */
export function Finding() {
  const [typed, setTyped] = useState('')
  const [asked, setAsked] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [owner, setOwner] = useState<string | null>(null)
  const { issues: found, isSearching } = useIssues(typed)
  const { issues: everything } = useIssues(asked)
  const say = (text: string) => {
    toast({ text })
  }
  return (
    <Part name="Finding">
      <Row name="From the server">
        <Menu
          label="TST-14 has to do with…"
          side="bottom start"
          width={460}
          head="TST-14 has to do with…"
          search="Find an issue"
          searchNote="Number or words"
          filter={false}
          onSearch={setTyped}
          nothing={isSearching ? 'Searching…' : 'No issue has this number or these words.'}
          button={<Button look="quiet" icon="plus">Add another</Button>}
        >
          {found.map((one) => (
            <MenuItem
              key={one.id}
              id={one.id}
              text={`${one.id} ${one.title}`}
              icon={<StatusMark kind={one.kind} silent />}
              right={'tied' in one ? 'Tied already' : undefined}
              isDisabled={'tied' in one}
              onAction={() => {
                say(`Tied to ${one.id}`)
              }}
            >
              <span className="gallery-id">
                <Found words={typed}>{one.id}</Found>
              </span>
              <Found words={typed}>{one.title}</Found>
            </MenuItem>
          ))}
        </Menu>
        <Picker
          label="Give it to"
          none="Give it to…"
          width={320}
          choices={people}
          value={owner}
          onChange={setOwner}
          foot={
            <>
              Whoever isn’t on shift can’t be given anything. New ones are made in{' '}
              <TextLink href="#crew">Crew and accounts</TextLink>.
            </>
          }
        />
        <Button
          onPress={() => {
            setIsOpen(true)
          }}
        >
          The command menu
        </Button>
        <Dialog
          label="Command menu"
          width={620}
          isOpen={isOpen}
          close="Close"
          onClose={() => {
            setIsOpen(false)
          }}
        >
          <MenuLines
            label="Commands"
            search="Find an issue, or say what to do"
            searchNote={<Keys press={['Esc']} />}
            filter={false}
            onSearch={setAsked}
            onClose={() => {
              setIsOpen(false)
            }}
            foot={
              <>
                <Keys press={['↑', '↓']} /> Choose
              </>
            }
          >
            <MenuSection title="Issues">
              {everything.map(({ id, title, kind }) => (
                <MenuItem
                  key={id}
                  id={id}
                  text={title}
                  icon={<StatusMark kind={kind} silent />}
                  right={<FlagMark kind="stuck" silent />}
                  onAction={() => {
                    say(`It would open ${id}`)
                  }}
                >
                  <Found words={asked}>{title}</Found>
                </MenuItem>
              ))}
            </MenuSection>
            <MenuSection title="Not there?">
              <MenuItem
                id="new"
                icon="write"
                onAction={() => {
                  say(`A new issue called “${asked}”`)
                }}
              >
                New issue
              </MenuItem>
              <MenuItem id="help" icon="link" href="https://example.com/help">
                Read about it
              </MenuItem>
            </MenuSection>
          </MenuLines>
        </Dialog>
      </Row>
      <Row name="Links">
        <span>
          Belongs to <TextLink href="#TST-2">TST-2, One agent for each issue</TextLink>
        </span>
        <TextLink href="#accounts" look="words">
          Look at AI accounts
        </TextLink>
        <TextLink href="https://example.com/pull/33">Pull request 33</TextLink>
        <Button href="https://example.com/sign-in">Sign in with your plan</Button>
        <Button href="#issues" look="primary" icon="list">
          All issues
        </Button>
        {/* Only its words are left. */}
        <Button href="javascript:alert(1)">Leads nowhere</Button>
        <TextLink href="//example.com">Nor does this</TextLink>
      </Row>
    </Part>
  )
}
