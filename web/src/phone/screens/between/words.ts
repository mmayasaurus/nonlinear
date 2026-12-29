import { atTime, hour, things, type MacNow } from '../../around.ts'
import type { IconName } from '../../../icons/icons.ts'

export interface BetweenWords {
  icon: IconName
  /** On the bar. */
  title: string
  more: string
  /** On what comes up from it. */
  head: string
  text: string
  works: readonly string[]
  later: readonly string[]
  foot: string
}

/** What stands between the phone and the Mac, in words. Nothing while the Mac is there. */
export function betweenWords(mac: MacNow, count: number, now: number): BetweenWords | null {
  const stood = atTime(mac.at, now)
  const toSend = count === 0 ? 'Nothing waits to be sent' : `${things(count)} ${count === 1 ? 'waits' : 'wait'} to be sent`
  switch (mac.is) {
    case 'here': return null
    case 'asleep':
      return {
        icon: 'moon',
        title: `Your Mac was last here ${stood}`,
        more: count === 0 ? 'Nothing waits for it' : `${things(count)} ${count === 1 ? 'waits' : 'wait'} for it`,
        head: 'Your Mac is asleep, or not online',
        text: `This is how things stood ${stood}. While it sleeps, your agents don’t work either.`,
        works: ['Read, answer, accept, send back', 'Write, change and create issues'],
        later: ['News from your agents', 'Pictures you haven’t opened here yet'],
        foot: count === 0 ? '' : `It takes ${count === 1 ? 'it' : 'them'} by itself when it is back. You can close the app.`,
      }
    case 'offline':
      return {
        icon: 'cloud',
        title: 'No internet',
        more: `As of ${stood.replace(/^at /, '')}. ${toSend}`,
        head: 'This phone has no internet',
        text: `You see how things stood ${stood}. Your Mac and your agents go on without you.`,
        works: ['Read, answer, accept, send back', 'Write, change and create issues'],
        later: ['News from your agents', 'Pictures you haven’t opened here yet'],
        foot: count === 0 ? '' : `${count === 1 ? 'It goes out' : 'They go out'} when the internet is back and Nonlinear is open. Nothing is sent twice.`,
      }
    case 'used_up': {
      const until = mac.until === undefined ? 'tomorrow' : hour(mac.until, now)
      return {
        icon: 'away',
        title: `Nothing new until ${until}`,
        more: 'Today’s free allowance is used up',
        head: 'Today’s free allowance is used up',
        text: `Your phone and your Mac meet online, and that is free up to a limit each day. It begins anew ${mac.until === undefined ? until : `at ${until}`}. It costs nothing, and nothing is lost.`,
        works: ['Read, answer, accept, send back', 'Your Mac and your agents go on'],
        later: [`News from your agents, since ${stood.replace(/^at /, '')}`, 'Your answers and changes, on the Mac'],
        foot: count === 0 ? '' : `${count === 1 ? 'It goes' : 'They go'} out after ${until}, as soon as Nonlinear is open.`,
      }
    }
  }
}
