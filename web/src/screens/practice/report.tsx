import { memo, useEffect, useState, type ReactNode } from 'react'
import { Windowed } from '../../parts/windowed.tsx'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import type { PracticeLine } from '../../wire/PracticeLine.ts'
import type { PracticeMissing } from '../../wire/PracticeMissing.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { counted, sizeInWords, typeName } from '../said/said.ts'
import type { PracticeProps } from './parts.tsx'

// Progress is checked on the clock. The report stays the same between copies.
export const Report = memo(function Report({ report, missingUrl }: {
  report: NonNullable<PracticeProps['report']>
  missingUrl?: PracticeProps['missingUrl']
}) {
  // Copies made before the separate counts were saved have only the original text.
  if (!('lines' in report)) return <section className="practice-box">
    {report.outside && <FromOutside />}
    <div className="practice-text"><Words>{report.theirs}</Words></div>
  </section>

  const { lines, files, missing, odd, kept_here, changed_meanwhile, trash, took_ms } = report
  const kept = lines.filter((line) => line.kept_only && !line.here)
  const shown = lines.filter((line) => !line.kept_only || line.here)
  const absent = missing.filter((item) => item.kind === 'files').length
  const here = lines.reduce((sum, line) => sum + line.here + line.kept_only, files)
  const total = lines.reduce((sum, line) => sum + (line.linear ?? 0), files + absent)
  const countedAll = lines.every((line) => line.linear !== null)
  return <>
    <section className="practice-box">
      <div className="practice-report-summary" role="status">
        <Icon name={report.all_there ? 'check' : 'flag'} size={18} color={report.all_there ? 'done' : 'prog'} />
        <h3>{report.all_there ? 'All items were copied.' :
          countedAll && here + missing.length === total && missing.length > 0 ?
            <>{number(here)} of {counted(total, 'item')} copied. {counted(missing.length, 'item')} missing.</> : 'Check the differences below.'}</h3>
      </div>
      <p>Nonlinear counted both sides again after copying. {report.outside && <FromOutside />}</p>
      <Counts lines={shown} missing={missing} files={{ here: files, absent, bytes: report.bytes }} />
    </section>
    {missing.length > 0 && <section className="practice-box">
      <h3>{counted(missing.length, 'item')} missing</h3>
      <ReportLines label="Missing items" place="missing" rows={missing} textOf={(item) =>
        [typeName(item.kind), item.name, item.outside && 'From outside', item.name !== item.id && item.id, item.why].filter(Boolean).join('. ')}>
        {(item) => <Missing key={item.id} item={item} missingUrl={missingUrl} />}
      </ReportLines>
    </section>}
    {kept.length > 0 && <section className="practice-box">
      <h3>Kept whole, not shown yet</h3>
      <p>Practice keeps the originals so they can be shown later without copying them again.</p>
      <Counts lines={kept} />
    </section>}
    {odd.length > 0 && <section className="practice-box">
      <h3>Things to check ({number(odd.length)})</h3>
      <ReportLines label="Things to check" place="odd" rows={odd.toSorted((a, b) => Number(b.incomplete) - Number(a.incomplete))} textOf={(item) =>
        [typeName(item.kind), item.what, number(item.count), item.outside && 'From outside', item.id, item.incomplete && 'Incomplete', item.why].filter(Boolean).join('. ')}>
        {(item) => <div>
          <strong><AsNamed>{typeName(item.kind)}</AsNamed> · <AsNamed>{item.what}</AsNamed> ({number(item.count)})</strong>
          {item.outside && <FromOutside />}
          {item.id && <p><AsNamed>{item.id}</AsNamed></p>}
          <p>{item.incomplete && 'Incomplete. '}<Words>{item.why}</Words></p>
        </div>}
      </ReportLines>
    </section>}
    {kept_here > 0 && <p>Practice kept the local version of {counted(kept_here, 'record')} because of changes or claims here.</p>}
    {changed_meanwhile.length > 0 && <section className="practice-box">
      <h3>{counted(changed_meanwhile.length, 'record')} changed in Linear during the copy</h3>
      {report.outside && <FromOutside />}
      <ReportLines label="Changed in Linear" place="changed" rows={changed_meanwhile} textOf={(change) => change}>
        {(change) => <p><Words>{change}</Words></p>}
      </ReportLines>
    </section>}
    {Object.keys(trash).length > 0 && <div>
      <h3>Counted separately in Linear’s trash</h3>
      {Object.entries(trash).map(([kind, count]) => <p key={kind}><AsNamed>{typeName(kind)}</AsNamed> · {number(count)}</p>)}
    </div>}
    <p>The count took {took_ms < 1000 ? counted(took_ms, 'millisecond') : counted(Math.round(took_ms / 1000), 'second')}.</p>
  </>
})

const lineKey = (_: unknown, i: number) => String(i)

function ReportLines<T>({ label, place, rows, textOf, children }: {
  label: string
  place: string
  rows: readonly T[]
  textOf: (row: T) => string
  children: (row: T) => ReactNode
}) {
  const [long, setLong] = useState(rows.length > 12)
  if (!long && rows.length > 12) setLong(true)
  if (!long) return rows.map((row, i) => <div key={i}>{children(row)}</div>)
  // A saved report doesn't change, and several lines can name the same issue.
  return <Windowed label={label} place={place} className="practice-lines" rows={rows} height={76}
    keyOf={lineKey} textOf={textOf}>{children}</Windowed>
}

function Missing({ item, missingUrl }: { item: PracticeMissing; missingUrl: PracticeProps['missingUrl'] }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!missingUrl || !item.id) return
    let here = true
    missingUrl(item.id).then((link) => { if (here) setUrl(link) }, () => { if (here) setUrl(null) })
    return () => { here = false }
  }, [item.id, missingUrl])
  return <div className="practice-missing-row">
    <div>
      <strong><AsNamed>{typeName(item.kind)}</AsNamed> · <AsNamed>{item.name || item.id}</AsNamed></strong>
      {item.outside && <FromOutside />}
      {item.name && item.id !== item.name && <p><AsNamed>{item.id}</AsNamed></p>}
      <p><Words>{item.why}</Words></p>
    </div>
    {url && <Button look="text" icon="link" href={url}>Open {item.id} in Linear</Button>}
  </div>
}

function Counts({ lines, missing = [], files }: {
  lines: PracticeLine[]
  missing?: readonly PracticeMissing[]
  files?: { here: number; absent: number; bytes: number }
}) {
  return <table className="practice-report">
    <thead>
      <tr>
        <th scope="col">Records</th>
        <th scope="col">In Linear</th>
        <th scope="col">{files ? 'Here' : 'Kept'}</th>
        <th scope="col"><span className="unseen">Status</span></th>
      </tr>
    </thead>
    <tbody>
      {lines.map(({ kind, linear, fetched, here, kept_only }) => {
        const missingCount = missing.filter((item) => item.kind === kind).length
        const arrived = here + kept_only
        const diff = linear !== null ? Math.max(0, linear - arrived) : missingCount
        const hasDiff = files !== undefined && ((linear !== null && linear !== arrived) || missingCount > 0)
        return <tr key={kind} data-diff={hasDiff || undefined}>
          <th scope="row">
            <AsNamed>{kind === 'relations' ? 'Issue links' : kind === 'history' ? 'What happened to each issue' : typeName(kind)}</AsNamed>
            {kind === 'links' && <p>Linear calls these attachments</p>}
            {(fetched !== linear || fetched !== arrived) && <p>{number(fetched)} fetched</p>}
          </th>
          <td>{linear === null ? 'Not counted' : number(linear)}</td>
          <td data-warn={hasDiff || undefined}>{number(arrived)}{here > 0 && kept_only > 0 && <p>{number(kept_only)} kept for later</p>}</td>
          <td>
            {files === undefined ? (
              <span className="practice-status-mark"><Icon name="folder" size={15} color="mut" /><span className="unseen">Kept for later</span></span>
            ) : hasDiff ? (
              <span className="practice-diff"><Icon name="flag" size={15} color="prog" />{diff > 0 ? `${number(diff)} missing` : 'Difference'}</span>
            ) : linear !== null ? (
              <span className="practice-status-mark"><Icon name="check" size={15} color="mut" /><span className="unseen">Matched</span></span>
            ) : null}
          </td>
        </tr>
      })}
      {files && <tr data-diff={files.absent > 0 || undefined}>
        <th scope="row">Files <p>{sizeInWords(files.bytes)}</p></th>
        <td>{number(files.here + files.absent)}</td>
        <td data-warn={files.absent > 0 || undefined}>{number(files.here)}</td>
        <td>
          {files.absent > 0 ? (
            <span className="practice-diff"><Icon name="flag" size={15} color="prog" />{number(files.absent)} missing</span>
          ) : (
            <span className="practice-status-mark"><Icon name="check" size={15} color="mut" /><span className="unseen">Matched</span></span>
          )}
        </td>
      </tr>}
    </tbody>
  </table>
}
