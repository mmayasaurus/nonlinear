import { Icon } from '../../icons/icon.tsx'
import { Logo } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, when, When } from '../../parts/ago.tsx'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { inDays } from '../history/past.ts'
import { DoesMark } from './does.tsx'
import type { LogLine } from './made-of.ts'
import { quoted, type LeadName } from './words.ts'
import './plan.css'

interface LogProps {
  /** The newest first. */
  lines: readonly LogLine[]
  lead: LeadName
  face: string | null
  ownerName: string
  /** The page of the plan. */
  planHref: string
}

/** What happened to a goal, who decided each step, and why. */
export function Log({ lines, lead, face, ownerName, planHref }: LogProps) {
  const days = inDays(lines)
  // One text for all of them, because that is what the clock takes. It changes at midnight.
  const names = useClock((now) => days.map(({ lines: [first] }) => (first ? when(first.at, now, 'day') : '')).join('\n')).split('\n')
  return (
    <div className="lead-log">
      <div>
        <header className="lead-top">
          <Portrait name={lead.start} face={face} size={48} silent />
          <div className="lead-top-words">
            <p className="lead-log-above"><TextLink href={planHref} look="words">Plan</TextLink></p>
            <h2 tabIndex={-1}>What happened, and why</h2>
          </div>
        </header>
        {days.map(({ key, lines: its }, i) => (
          <section key={key} aria-label={names[i]}>
            <h3>{names[i]}</h3>
            <ol>{its.map((line) => <Line key={line.key} {...{ line, lead, face, ownerName }} />)}</ol>
          </section>
        ))}
        <p className="lead-log-foot"><Words>{`Words in quotation marks are ${lead.name}’s own. Press a line to open what it is about.`}</Words></p>
      </div>
    </div>
  )
}

function Line({ line: { at, does, text, by, why, href }, lead, face, ownerName }: { line: LogLine } & Pick<LogProps, 'lead' | 'face' | 'ownerName'>) {
  const inside = (
    <>
      <span className="lead-log-when"><When at={at} form="time" /></span>
      <span className="lead-log-mark"><DoesMark does={does} size={18} /></span>
      <span className="lead-log-words">
        <strong><Words>{text}</Words></strong>
        {why.trim() !== '' && <span><Words>{by === 'lead' ? quoted(why.trim()) : why.trim()}</Words></span>}
      </span>
      <span className="lead-log-who">
        {by === 'rule' ? <span className="lead-log-ours"><Logo size={18} /></span> : <Portrait name={by === 'owner' ? ownerName : lead.start} face={by === 'owner' ? null : face} owner={by === 'owner'} size={22} silent />}
        <strong><Words>{by === 'rule' ? 'A rule' : by === 'owner' ? 'You' : lead.start}</Words></strong>
      </span>
      <span className="lead-log-goes">{href !== null && <Icon name="chevron" size={13} color="mut" />}</span>
    </>
  )
  return <li>{href === null ? <div className="lead-log-line">{inside}</div> : <Leads className="lead-log-line" href={href}>{inside}</Leads>}</li>
}
