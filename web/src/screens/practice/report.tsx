import { FromOutside } from '../../icons/marks.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import type { PracticeLine } from '../../wire/PracticeLine.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { counted, sizeInWords, typeName } from '../said/said.ts'
import type { PracticeProps } from './parts.tsx'

export function Report({ report }: { report: NonNullable<PracticeProps['report']> }) {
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
      <h3>{report.all_there ? 'Everything arrived.' :
        countedAll && here + missing.length === total && missing.length > 0 ?
          <>{number(here)} of {counted(total, 'item')} arrived.</> : 'Check the differences below.'}</h3>
      <p>Nonlinear counted both sides again after copying. {report.outside && <FromOutside />}</p>
      <Counts lines={shown} files={{ here: files, absent, bytes: report.bytes }} />
    </section>
    {missing.length > 0 && <section className="practice-box">
      <h3>{counted(missing.length, 'item')} missing</h3>
      {missing.map((item, i) => <div key={i}>
        <strong><AsNamed>{typeName(item.kind)}</AsNamed> · <AsNamed>{item.name || item.id}</AsNamed></strong>
        {item.outside && <FromOutside />}
        {item.name && item.id !== item.name && <p><AsNamed>{item.id}</AsNamed></p>}
        <p><Words>{item.why}</Words></p>
      </div>)}
    </section>}
    {kept.length > 0 && <section className="practice-box">
      <h3>Kept whole, not shown yet</h3>
      <p>Practice keeps the originals so they can be shown later without copying them again.</p>
      <Counts lines={kept} />
    </section>}
    {odd.length > 0 && <section className="practice-box">
      <h3>Things to check</h3>
      {odd.map((item, i) => <div key={i}>
        <strong><AsNamed>{typeName(item.kind)}</AsNamed> · <AsNamed>{item.what}</AsNamed> ({number(item.count)})</strong>
        {item.outside && <FromOutside />}
        {item.id && <p><AsNamed>{item.id}</AsNamed></p>}
        <p>{item.incomplete && 'Incomplete. '}<Words>{item.why}</Words></p>
      </div>)}
    </section>}
    {kept_here > 0 && <p>Practice kept the local version of {counted(kept_here, 'record')} because of changes or claims here.</p>}
    {changed_meanwhile.length > 0 && <section className="practice-box">
      <h3>{counted(changed_meanwhile.length, 'record')} changed in Linear during the copy</h3>
      {report.outside && <FromOutside />}
      {changed_meanwhile.map((change, i) => <p key={i}><Words>{change}</Words></p>)}
    </section>}
    {Object.keys(trash).length > 0 && <div>
      <h3>Counted separately in Linear’s trash</h3>
      {Object.entries(trash).map(([kind, count]) => <p key={kind}><AsNamed>{typeName(kind)}</AsNamed> · {number(count)}</p>)}
    </div>}
    <p>The count took {took_ms < 1000 ? counted(took_ms, 'millisecond') : counted(Math.round(took_ms / 1000), 'second')}.</p>
  </>
}

function Counts({ lines, files }: { lines: PracticeLine[]; files?: { here: number; absent: number; bytes: number } }) {
  return <table className="practice-report">
    <thead><tr><th scope="col">Records</th><th scope="col">In Linear</th><th scope="col">{files ? 'Here' : 'Kept'}</th></tr></thead>
    <tbody>
      {lines.map(({ kind, linear, fetched, here, kept_only }) => <tr key={kind}>
        <th scope="row">
          <AsNamed>{kind === 'relations' ? 'Ties between issues' : kind === 'history' ? 'What happened to each issue' : typeName(kind)}</AsNamed>
          {kind === 'links' && <p>Linear calls these attachments</p>}
          {(fetched !== linear || fetched !== here + kept_only) && <p>{number(fetched)} fetched</p>}
        </th>
        <td>{linear === null ? 'Not counted' : number(linear)}</td>
        <td>{number(here + kept_only)}{here > 0 && kept_only > 0 && <p>{number(kept_only)} kept for later</p>}</td>
      </tr>)}
      {files && <tr>
        <th scope="row">Files <p>{sizeInWords(files.bytes)}</p></th>
        <td>{number(files.here + files.absent)}</td>
        <td>{number(files.here)}{files.absent > 0 && <p>{number(files.absent)} missing</p>}</td>
      </tr>}
    </tbody>
  </table>
}
