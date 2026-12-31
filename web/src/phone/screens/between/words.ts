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
  const toSend = count === 0 ? 'Nothing queued to send' : `${things(count)} ${count === 1 ? 'waits' : 'wait'} to be sent`
  switch (mac.is) {
    case 'here': return null
    case 'asleep':
      return {
        icon: 'moon',
        title: `Last connected to your Mac ${stood}`,
        more: count === 0 ? 'Nothing waiting for your Mac' : `${things(count)} ${count === 1 ? 'is' : 'are'} waiting for your Mac`,
        head: 'Your Mac is asleep or offline',
        text: `Last updated ${stood}. Your agents don’t work while your Mac sleeps.`,
        works: ['Read, answer, accept, send back', 'Write, edit and create issues'],
        later: ['News from your agents', 'Pictures you haven’t opened here yet'],
        foot: count === 0 ? '' : `Your Mac picks ${count === 1 ? 'it' : 'them'} up automatically when it reconnects. You can close the app.`,
      }
    case 'offline':
      return {
        icon: 'cloud',
        title: 'No internet',
        more: `As of ${stood.replace(/^at /, '')}. ${toSend}`,
        head: 'This phone has no internet',
        text: `Last updated ${stood}. Your Mac and agents are still working.`,
        works: ['Read, answer, accept, send back', 'Write, edit and create issues'],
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
        text: `Your phone connects to your Mac online for free up to a daily limit. The limit resets ${mac.until === undefined ? until : `at ${until}`}. It costs nothing, and nothing is lost.`,
        works: ['Read, answer, accept, send back', 'Your Mac and agents keep working'],
        later: [`News from your agents, since ${stood.replace(/^at /, '')}`, 'Your replies and changes on your Mac'],
        foot: count === 0 ? '' : `${count === 1 ? 'It goes' : 'They go'} out after ${until}, as soon as Nonlinear is open.`,
      }
    }
  }
}
