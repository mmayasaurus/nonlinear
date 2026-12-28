import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Head } from './head.tsx'
import { addressOf, nameOf, type Leads } from './screen.ts'

type Nothing = Extract<Leads, { to: 'nowhere' }>

/** What the window says instead of a screen, for an address that leads nowhere: what isn't
    there, why that may be, and a way on. */
export function wordsOf({ why, named = '', screen }: Nothing, path: string): { title: string; says: string } {
  switch (why) {
    case 'team':
      return { title: `There is no team “${named}”`, says: 'It may be in the trash, or the address was written wrong.' }
    case 'project':
      return { title: `There is no project with the number ${named}`, says: 'It may be in the trash, or the address was written wrong.' }
    case 'issue':
      return { title: `There is no issue ${named}`, says: 'It may be in the trash, or there never was one with this ID.' }
    case 'page':
      return {
        title: `${screen ? nameOf(screen, { words: {} }) : 'This screen'} has no page “${named}”`,
        says: 'The address was written wrong, or it is from another version of Nonlinear.',
      }
    case 'no team':
      return {
        title: 'There is no team yet',
        says: screen
          ? 'Every issue belongs to a team. Add one, and you can write down the first thing that needs doing.'
          : 'Every issue belongs to a team, and this version has no page yet that adds one. As soon as there is a team, its issues show here by themselves.',
      }
    case 'nothing':
      return {
        title: 'There are no screens here yet',
        says: 'They are still being built. Nothing is wrong with your issues, and your agents can go on working.',
      }
    case 'address':
      return {
        title: 'Nothing is at this address',
        says: `Nonlinear has no screen at ${path}. The address was written wrong, or it is from another version of Nonlinear.`,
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
  const { title, says } = wordsOf(nothing, path)
  return (
    <>
      <Head title={titleOf(nothing)} />
      <div className="nowhere">
        <Empty
          icon="search"
          title={title}
          actions={nothing.why === 'no team' && nothing.screen ? <Button look="primary" href={addressOf(nothing.screen.address)}>Add a team</Button> : home && <Button look="primary" href={home.address}>{`Go to ${home.name}`}</Button>}
        >
          {says}
        </Empty>
      </div>
    </>
  )
}
