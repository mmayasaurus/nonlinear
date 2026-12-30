import type { ReactNode } from 'react'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { Button } from '../parts/button.tsx'
import { Words } from '../parts/long-words.tsx'
import type { Color } from '../theme/palettes.ts'
import { nameOf, restOf } from './how.ts'
import { Foot, KnowHow, Page } from './page.tsx'
import { Head, Say } from './pieces.tsx'
import type { WalkProps } from './props.ts'

/** Before the first step: what one gets, what it costs, and what to have ready. */
export function BeforePage({ walk, beside = [], onOther, onPage, onLater }: WalkProps) {
  const { steps, minutes, went_through: wentThrough } = walk
  const secret = steps.find(({ asks }) => asks.some(({ form }) => form === 'secret'))
  const first = steps[0]
  const over = [
    'Guided setup',
    steps.length === 1 ? '1 step' : `${String(steps.length)} steps`,
    ...(minutes === null ? [] : [`about ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`]),
    ...(wentThrough === null ? ['Not tested yet'] : []),
  ]
  return (
    <Page
      name={walk.title}
      foot={
        <Foot note="Setup starts when you choose “Begin step 1”." onLater={onLater}>
          {first && (
            <Button look="primary" size="tall" onPress={() => { onPage({ on: 'step', step: first.id }) }}>
              Begin step 1
            </Button>
          )}
        </Foot>
      }
    >
      <Head over={<strong>{over.join(' · ')}</strong>} name={walk.title} action={<KnowHow onPage={onPage} />}>
        <p className="walk-lead" data-quiet>Stop at any step and resume later.</p>
      </Head>
      <ul className="walk-card" aria-label="Before you begin">
        <Row icon="cloud" color="acc" name="What you get"><Paragraphs>{walk.gets}</Paragraphs></Row>
        <Row icon="tag" name="What it costs"><Paragraphs isLoud>{walk.costs}</Paragraphs></Row>
        {walk.have_ready.length > 0 && (
          <Row icon="person" name="What you need">
            <ul className="walk-ready">{walk.have_ready.map((one) => <li key={one}><Say explain>{one}</Say></li>)}</ul>
          </Row>
        )}
      </ul>
      {secret && (
        <div className="walk-well" role="note">
          <Icon name="key" size={18} color="acc" />
          <p>
            <strong>Nobody sees what you paste.</strong> Step {steps.indexOf(secret) + 1} asks for a secret. Enter it in the Mac dialog. This page never receives it.
          </p>
        </div>
      )}
      {beside.length > 0 && (
        <p className="walk-beside">
          Prefer another way?
          {beside.map(({ id, title }) => <Button key={id} look="text" onPress={() => { onOther(id) }}><Words>{title}</Words></Button>)}
        </p>
      )}
    </Page>
  )
}

function Row({ icon, color = 'mut', name, children }: { icon: IconName; color?: Color; name: string; children: ReactNode }) {
  return (
    <li className="walk-row">
      <Icon name={icon} size={20} color={color} />
      <div>
        <h2>{name}</h2>
        {children}
      </div>
    </li>
  )
}

/** Each line is a paragraph, and all after the first are quieter. `isLoud`: its first sentence
    says it all. */
function Paragraphs({ children, isLoud = false }: { children: string; isLoud?: boolean }) {
  return children.split('\n').map((line, i) => (
    <p key={i} data-quiet={i > 0 || undefined}>
      {isLoud && i === 0
        ? <><strong><Say>{`${nameOf(line)}.`}</Say></strong> <Say explain>{restOf(line)}</Say></>
        : <Say explain>{line}</Say>}
    </p>
  ))
}
