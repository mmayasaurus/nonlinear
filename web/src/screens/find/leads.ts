import type { Hit } from '../../wire/Hit.ts'
import { addressOf } from '../shell/screen.ts'

/** Search, with these words. */
export const searchFor = (words: string) => (words.trim() === '' ? '/search' : `/search?words=${encodeURIComponent(words.trim())}`)

const ISSUE = '/issue/:issue'
const FILE = '/issue/:issue/file/:file'
const PROJECT = '/project/:project/:page?'

export const projectPagesHref = (project: number) => addressOf(PROJECT, { project, page: 'pages' })
export const pageHref = ({ project, id }: { project: number | null; id: number }) =>
  `${project === null ? '/docs' : projectPagesHref(project)}?doc=${String(id)}`

/** A line of the shared brain. */
export const isFact = ({ kind }: Pick<Hit, 'kind'>) => kind === 'decision' || kind === 'learned' || kind === 'rule'

/** Where a hit is: a comment on the page of its issue, a fact in the shared brain of its project.
    Nothing if no screen that is there shows it. */
export function leadsTo({ kind, id, file, project }: Pick<Hit, 'kind' | 'id' | 'file' | 'project'>, isBuilt: (address: string) => boolean): string | undefined {
  if (kind === 'folder_note' && isBuilt('/docs')) {
    const slash = id.indexOf('/')
    return folderHref(Number(id.slice(0, slash)), id.slice(slash + 1))
  }
  if (kind === 'page' && isBuilt('/docs')) return pageHref({ project, id: Number(id) })
  if (kind === 'file' && file !== null && isBuilt(FILE)) return addressOf(FILE, { issue: id, file })
  if (kind === 'issue' || kind === 'comment' || kind === 'file') return isBuilt(ISSUE) ? addressOf(ISSUE, { issue: id }) : undefined
  return project !== null && isBuilt(PROJECT) ? `${addressOf(PROJECT, { project, page: 'brain' })}?fact=${encodeURIComponent(id)}` : undefined
}

const issuePlaces: Record<string, string | undefined> = { description: 'Description', done_means: 'Done means' }
const commentPlaces: Record<string, string | undefined> = { resolution: 'Resolution', proof: 'Proof' }

/** Before the words that were found: where in the issue they stand. Nothing where the line says
    it already. */
export const placeOfHit = ({ kind, place }: Pick<Hit, 'kind' | 'place'>) =>
  kind === 'issue' ? issuePlaces[place] : kind === 'comment' ? commentPlaces[place] : undefined

export const folderHref = (id: number, path = '') =>
  `/docs?folder=${String(id)}${path ? `&path=${encodeURIComponent(path)}` : ''}`
