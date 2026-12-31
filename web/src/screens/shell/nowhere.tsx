import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { roomKey } from '../../store/ops.ts'
import { RoomDraft } from '../rooms/live.tsx'
import { useIsBuilt } from './around.ts'
import { Head } from './head.tsx'
import { addressOf, nameOf, type Leads } from './screen.ts'

type Nothing = Extract<Leads, { to: 'nowhere' }>

/** What the window says instead of a screen, for an address that leads nowhere: what isn't
    there, why that may be, and a way on. */
export function wordsOf({ why, named = '', screen }: Nothing, path: string): { title: string; says: string } {
  switch (why) {
    case 'team':
      return { title: `There is no team “${named}”`, says: 'It may be in Trash. Check the address.' }
    case 'project':
      return { title: `There is no project with the number ${named}`, says: 'It may be in Trash. Check the address.' }
    case 'issue':
      return { title: `There is no issue ${named}`, says: 'Check the issue ID. It should look like ABC-12.' }
    case 'page':
      return {
        title: `${screen ? nameOf(screen, { words: {} }) : 'This screen'} has no page “${named}”`,
        says: 'Check the address. It may be incorrect or from another version of Nonlinear.',
      }
    case 'no team':
      return {
        title: 'No teams yet',
        says: screen
          ? 'Add a team to create your first issue. Every issue belongs to a team.'
          : 'Every issue needs a team. You can’t add a team in this version yet. Issues appear automatically once a team exists.',
      }
    case 'nothing':
      return {
        title: 'No screens available yet',
        says: 'They are still being built. Nothing is wrong with your issues, and your agents can go on working.',
      }
    case 'address':
      return {
        title: 'Nothing is at this address',
        says: `No screen found at ${path}. Check the address. It may be incorrect or from another version of Nonlinear.`,
      }
  }
}

/** What the window is called then. One without anything to show has only its own name. */
export const titleOf = (leads: Leads) => (leads.to === 'nowhere' && (leads.why === 'nothing' || leads.why === 'no team') ? 'Nonlinear' : 'Nothing here')

interface NowhereProps {
  nothing: Nothing
  /** The address that was asked for. */
  path: string
  /** Where the window begins, and what that is called. Nothing if it has no screen at all. */
  home: { address: string; name: string } | undefined
}

export function Nowhere({ nothing, path, home }: NowhereProps) {
  const isBuilt = useIsBuilt()
  const { title, says } = wordsOf(nothing, path)
  const canRestore = (nothing.why === 'project' || nothing.why === 'team') && isBuilt('/trash')
  return (
    <>
      <Head title={titleOf(nothing)} />
      {nothing.why === 'project' && nothing.named && path === `/project/${nothing.named}/room` && (
        <div className="room-lost"><RoomDraft about={roomKey({ project: Number(nothing.named) })} /></div>
      )}
      <div className="nowhere">
        <Empty
          icon="search"
          title={title}
          actions={nothing.why === 'no team' && nothing.screen ? (
            <Button look="primary" href={addressOf(nothing.screen.address)}>Add a team</Button>
          ) : (canRestore || home) && (
            <>
              {canRestore && <Button href="/trash">Open Trash</Button>}
              {home && <Button look="primary" href={home.address}>{`Go to ${home.name}`}</Button>}
            </>
          )}
        >
          {says}
        </Empty>
      </div>
    </>
  )
}
