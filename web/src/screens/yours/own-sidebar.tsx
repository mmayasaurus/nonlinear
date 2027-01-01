import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem, MenuRule, SubMenu } from '../../parts/actions/offer.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useDrafts } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { Sidebar } from '../../wire/Sidebar.ts'
import { splitAddress } from '../command/lately.ts'
import { find } from '../shell/router.tsx'
import { addressOf, entryOf, type Built } from '../shell/screen.ts'
import type { SideFold } from '../shell/sidebar.tsx'
import { keyOf, linesOf, placeOf, siblings, whatOf, type DropTarget, type FavoriteLine } from './favorites.ts'
import { Favorites, SectionGrip } from './favorites-list.tsx'
import type { OwnSidebar } from './live-favorites.tsx'
import type { Favorite } from './made-of.ts'
import { useNameReview } from './rename.tsx'
import { SavedLinks, viewAddress } from './saved-views.tsx'
import { addPin, arrange, firstLayout, hide, moveIn, movePin, removeSection, reset, show, type Group } from './sidebar-order.ts'
import { useSidebarDrag } from './sidebar-drag.ts'

const labels = { pinned: 'Pinned', views: 'Saved views', projects: 'Projects' }
type Section = keyof typeof labels
type Editor = { key: string; name: string; source?: { href: string; pin: Favorite | undefined } }
type Choice = { key: string; name: string; choose: () => void }
type Picker = { key: string; title: string; at: HTMLElement }
const projectHref = ({ id }: ProjectView) => addressOf('/project/:project/:page?', { project: id })
const title = (line: Built) => typeof line.name === 'string' ? line.name : line.address
const sideRow = (key: string) => [...document.querySelectorAll<HTMLElement>('#sidebar [data-side-key]')].find((row) => row.dataset['sideKey'] === key)

/** Only the sidebar uses the order. All other ways to a screen still use the list of screens. */
export function useOwnSidebar(own: OwnSidebar | undefined, places: Built[], projects: readonly ProjectView[], team: string | undefined,
  projectFold: SideFold, countOf: (line: Built) => ReactNode) {
  const [editor, edit] = useState<Editor>()
  const [picker, pick] = useState<Picker>()
  const saved = own?.sidebar ?? { pins: [], layout: firstLayout }
  const { layout, pins } = saved
  const off = own?.off
  const folders = own?.folders ?? []
  const closed = new Set(folders.filter(({ id }) => layout.folded.includes(String(id))).map(({ id }) => id))
  const hiddenKeys = new Set(layout.hidden.filter((key) => key !== '/waiting'))
  const favorites = (own?.favorites ?? []).filter(({ href }) => !own?.fixed.has(href) && !hiddenKeys.has(href))
  const folded = layout.folded.includes('pinned')
  const waiting = favorites.find((one) => one.href === '/waiting')
  const showWaiting = waiting && (waiting.folder === null ? folded : closed.has(waiting.folder))
  const available = showWaiting ? { ...saved, pins: pins.filter(({ id }) => id !== waiting.id) } : saved
  const shownPins = folded ? favorites.filter((one) => one.folder !== null) : favorites
  const byAddress = new Map(places.flatMap((line) => {
    const href = entryOf(line, team)
    return href ? [[href, line] as const] : []
  }))
  const names = new Map([...byAddress].map(([href, line]) => [href, title(line)]))
  for (const pin of own?.favorites ?? []) if (!names.has(pin.href)) names.set(pin.href, pin.name)
  const views = own?.views ?? []
  const groupName = (key: Section) => layout.names[key] ?? labels[key]
  const roots = siblings(favorites, folders, null)
  const groups = [...new Set(roots.map((key) => key.startsWith('folder ') ? key : 'pinned'))]
  for (const key of Object.keys(labels) as Section[]) names.set(key, groupName(key))
  for (const project of projects) names.set(projectHref(project), project.name)
  for (const view of views) names.set(viewAddress(view.id), view.name)
  const byGroup = new Map<string, Group>()
  const orders = new Map<Group, string[]>()
  const lists = new Map<Group, string[]>()
  const list = (group: Group, keys: string[]) => {
    for (const key of keys) byGroup.set(key, group)
    const order = arrange(keys, layout[group])
    orders.set(group, order)
    lists.set(group, show(available, order).filter((key) => byGroup.get(key) === group))
  }
  const visible = (group: Group) => lists.get(group) ?? []
  const forGroup = (key: string) => byGroup.get(key)
  list('places', [...byAddress.keys()])
  list('projects', projects.map(projectHref))
  list('views', views.map(({ id }) => viewAddress(id)))
  if (visible('views').length) groups.push('views')
  groups.push('projects')
  list('sections', groups)
  const sorted = <T,>(group: Group, list: readonly T[], keyOf: (one: T) => string) => {
    const all = new Map(list.map((one) => [keyOf(one), one]))
    return visible(group).flatMap((key) => all.get(key) ?? [])
  }
  const save = (next: Sidebar, words: string, then?: () => void) => own?.change(next, words, then)
  const change = (next: Partial<typeof layout>, words: string) => save({ pins, layout: { ...layout, ...next } }, words)
  const fold = (key: string) => {
    const was = layout.folded.includes(key)
    change({ folded: was ? layout.folded.filter((one) => one !== key) : [...layout.folded, key] }, was ? 'Expanded the section.' : 'Collapsed the section.')
  }
  const move = (group: Group, key: string, target: string, side: 'before' | 'after', fromPin?: number) => {
    if (key === target) return
    const next = moveIn(orders.get(group) ?? [], key, target, side)
    save({ pins: fromPin === undefined ? pins : pins.filter((item) => item.id !== fromPin), layout: { ...layout, [group]: next } }, 'Moved the sidebar entry.')
  }
  const putIn = (href: string, folder: number | null, to?: DropTarget) => {
    if (!own || !names.has(href)) return
    const was = own.favorites.find((item) => item.href === href)
    const next = was ? saved : addPin(saved, href, folder)
    if (!to) {
      if (was) own.move({ what: { favorite: was.id }, into: folder, before: null })
      else save(next, 'Moved to a section.')
      return
    }
    // The target lines are exactly the ones on screen. The source may be new
    // or Waiting, shown in Places while its pin is in a folded section.
    const item = was ?? next.pins.at(-1)
    if (!item) return
    const favorite: Favorite = was ?? { ...item, href, kind: 'view' }
    const all = was ? own.favorites : [...own.favorites, favorite]
    const key = keyOf({ favorite: item.id })
    const lines: FavoriteLine[] = [...pinLines, { key, is: 'favorite', favorite, inside: item.folder }]
    const placement = placeOf(lines, all, folders, key, to)
    if (was) {
      if (placement) own.move(placement)
      return
    }
    const before = { ...next, layout: { ...next.layout, folded: layout.folded } }
    save(placement ? movePin(before, all, folders, placement) : next, 'Moved to a section.')
  }
  const sectionNames = new Map(folders.map((one) => [String(one.id), one.name]))
  for (const key of Object.keys(labels) as Section[]) sectionNames.set(key, groupName(key))
  const newSection = () => { edit({ key: '', name: '' }) }
  const hidden = layout.hidden.flatMap((key): Choice[] => {
    const name = names.get(key)
    return !name ? [] : [{ key, name, choose: () => {
      const pin = pins.find((item) => item.href === key)
      const group = pin ? (pin.folder === null ? 'pinned' : String(pin.folder)) : forGroup(key)
      const parent = group === 'sections' ? key : group
      const folded = layout.folded.filter((one) => one !== parent)
      if (parent === 'projects' && !folded.includes('projects-open')) folded.push('projects-open')
      change({ hidden: layout.hidden.filter((one) => one !== key && one !== parent), folded }, 'Shown in the sidebar.')
    } }]
  })
  const destinations = (href: string, pin?: Favorite): Choice[] => {
    const choices = folders.filter(({ id }) => id !== pin?.folder).map(({ id, name }) => ({
      key: String(id), name, choose: () => {
        if (pin) own?.move({ what: { favorite: pin.id }, into: id, before: null })
        else putIn(href, id)
      },
    }))
    if (pin?.folder !== null) choices.unshift({ key: 'pinned', name: groupName('pinned'), choose: () => {
      if (pin) own?.move({ what: { favorite: pin.id }, into: null, before: null })
      else putIn(href, null)
    } })
    const group = forGroup(href)
    if (pin && group) choices.unshift({ key: 'original', name: group === 'projects' || group === 'views' ? groupName(group) : 'Places', choose: () => { own?.remove(pin.id) } })
    return choices
  }
  const pinLines = linesOf(shownPins, folders, closed)
  const pinByKey = new Map(pinLines.map((line) => [line.key, line]))
  const neighbors = new Map<number | null, string[]>()
  for (const line of pinLines) {
    if (line.is !== 'favorite') continue
    const keys = neighbors.get(line.inside) ?? []
    keys.push(line.key)
    neighbors.set(line.inside, keys)
  }
  const menu = (key: string, group?: Group, line?: FavoriteLine) => {
    if (!own) return null
    const pin = line?.is === 'favorite' ? line.favorite : undefined
    const href = pin?.href ?? key
    const folder = line?.is === 'folder' ? line.folder : undefined
    const section = group === 'sections' || folder !== undefined
    const id = folder ? String(folder.id) : key
    const name = sectionNames.get(id) ?? names.get(href) ?? pin?.name ?? ''
    const near = group ? visible(group) : together && pin?.folder === null ? roots : neighbors.get(pin?.folder ?? null) ?? []
    const at = near.indexOf(key)
    const step = (by: number) => {
      const target = near[at + by]
      if (!target) return
      if (group) move(group, key, target, by < 0 ? 'before' : 'after')
      else {
        const before = by < 0 ? target : near[at + 2]
        own.move({ what: whatOf(key), into: pin?.folder ?? null, before: before ? whatOf(before) : null })
      }
    }
    const options = (title: string) => {
      const at = sideRow(key)
      if (at) pick({ key, title, at })
    }
    return <>
      {section && <MenuItem icon="write" off={off} onAction={() => { edit({ key: id, name }) }}>Rename</MenuItem>}
      <MenuItem icon={<span style={{ rotate: '-90deg' }}><Icon name="chevron" size={15} /></span>} off={off ?? (at <= 0 ? 'Already first' : undefined)} onAction={() => { step(-1) }}>Move up</MenuItem>
      <MenuItem icon={<span style={{ rotate: '90deg' }}><Icon name="chevron" size={15} /></span>} off={off ?? (at + 1 >= near.length ? 'Already last' : undefined)} onAction={() => { step(1) }}>Move down</MenuItem>
      {!section && <SubMenu label="Move to section" icon="folder" off={off} onAction={() => { options('Move to section') }}>
        {items(destinations(href, pin), href)}
      </SubMenu>}
      {!section && href !== '/waiting' && <MenuItem icon="close" off={off} onAction={() => { save(hide(saved, href), 'Hidden from the sidebar.') }}>Hide from sidebar</MenuItem>}
      <MenuItem icon="plus" off={off} onAction={newSection}>New section</MenuItem>
      {section && <MenuItem icon="close" off={off} onAction={() => {
        if (folder) {
          const ordinary = new Set(byAddress.keys())
          for (const { href, folder: parent } of pins) {
            if (parent !== folder.id || !href || ordinary.has(href)) continue
            const match = find(places, href)
            if (match && entryOf(match.screen, match.parts['team']) === href) ordinary.add(href)
          }
          save(removeSection(saved, folder.id, ordinary), 'Removed the section. Its links are under Pinned.')
        } else if (key === 'pinned') save(removeSection(saved, null), 'Removed the section and unpinned its links.')
        else save(hide(saved, key), 'Removed the section from the sidebar.')
      }}>Remove section</MenuItem>}
      <MenuRule />
      <SubMenu label="Hidden places" icon="list" off={off ?? (!hidden.length ? 'No hidden places' : undefined)} onAction={() => { options('Hidden places') }}>
        {items(hidden)}
      </SubMenu>
      <MenuItem icon="undo" off={off} onAction={() => { save(reset(saved, projectFold[0]), 'Reset the sidebar.') }}>Reset sidebar</MenuItem>
    </>
  }
  const heading = (key: Section) => <>
    {own && off === undefined && visible('sections').length > 1 && <SectionGrip id={key} name={groupName(key)} drag={drag.grid} />}
    <Actions name={groupName(key)}>{menu(key, 'sections')}</Actions>
  </>
  const items = (choices: Choice[], href?: string) => <>
    {choices.map(({ key, name, choose }) => <MenuItem key={key} text={name} onAction={choose} off={off}><Words>{name}</Words></MenuItem>)}
    {href && <MenuItem icon="plus" off={off} onAction={() => { edit({ key: '', name: '', source: { href, pin: own?.favorites.find((one) => one.href === href) } }) }}>New section</MenuItem>}
  </>
  const pinMenu = (line: FavoriteLine) => {
    const item = line.is === 'favorite' ? line.favorite : undefined
    const name = line.is === 'folder' ? line.folder.name : line.favorite.name
    return <Actions name={name} {...(item && { href: item.href, pin: { isOn: true, off, toggle: () => { own?.remove(item.id) } } })}>{menu(line.key, item ? undefined : 'sections', line)}</Actions>
  }
  const drag = useSidebarDrag({ own, forGroup, pinByKey, putIn, move, names })
  const picked = picker && pinByKey.get(picker.key)
  const pin = picked?.is === 'favorite' ? picked.favorite : undefined
  const choices = !picker ? [] : picker.title === 'Hidden places' ? hidden : destinations(pin?.href ?? picker.key, pin)
  const sectionButton = (key: Section, count: number) => <div className="side-label-line" data-actions {...drag.row(key)}>
    <h2 id={'side-' + key} className="side-label">
      <Button look="plain" size="snug" aria-expanded={!layout.folded.includes(key)} onPress={() => { fold(key) }} off={off}>
        <span><Words>{groupName(key)}</Words></span>
        <span className="favorite-fold" data-open={layout.folded.includes(key) ? undefined : true}><Icon name="chevron" size={13} /></span>
        {layout.folded.includes(key) && <span className="side-count">{count}</span>}
      </Button>
    </h2>
    {key === 'pinned' && <IconButton icon="plus" iconSize={15} size={26} label="New section" off={off} onPress={newSection} />}
    {heading(key)}
  </div>
  const orderedViews = sorted('views', views, (one) => viewAddress(one.id))
  const here = own?.here ?? ''
  const { path, choices: query } = splitAddress(here)
  // Prefer a pin for this exact layout. Other choices can name distinct pages, such as a milestone.
  const layoutOnly = path.startsWith('/view/') || (/^\/project\/\d+$/.test(path) && /^\?view=[^&]+$/.test(query))
  const hasVisiblePin = (href: string) => pinLines.some((line) => line.is === 'favorite' && line.favorite.href === href)
  const currentPin = layoutOnly && !hasVisiblePin(here) ? path : here
  // Before the first section move a folder can stand between two ungrouped pins.
  // Render that old list in one piece, in its original order.
  const together = !layout.sections.length && groups.includes('pinned') && folders.length > 0
  const sections = visible('sections').filter((key) => !together || !key.startsWith('folder '))
  const pinned = (key: string) => {
    if (!own) return null
    const header = key === 'pinned' && sectionButton('pinned', favorites.filter((one) => one.folder === null).length)
    if (folded && header && !together) return <section className="side-group" aria-labelledby="side-pinned">{header}</section>
    const line = pinByKey.get(key)
    const name = line?.is === 'folder' ? line.folder.name : groupName('pinned')
    return <Favorites favorites={shownPins} folders={folders} closed={closed} here={currentPin} off={off} onOpen={own.onOpen} onMove={own.move}
      {...(!together && { part: { key, name } })} drag={{ ...drag.grid, lines: pinLines }} heading={header} menu={pinMenu} countOf={({ href }) => {
        const line = byAddress.get(href)
        return line && countOf(line)
      }}
      onFold={(id) => { fold(String(id)) }} />
  }
  const projectClosed = layout.folded.includes('projects') || (projectFold[0] && !layout.folded.includes('projects-open'))
  const foldProjects: SideFold = !own ? projectFold : [projectClosed, (next) => {
    if (off) return
    const kept = layout.folded.filter((id) => id !== 'projects' && id !== 'projects-open')
    change({ folded: [...kept, next ? 'projects' : 'projects-open'] }, next ? 'Collapsed the section.' : 'Expanded the section.')
  }]
  return {
    places: visible('places').flatMap((key) => byAddress.get(key) ?? []),
    projects: sorted('projects', projects, projectHref),
    sections, groupName, heading, menu, drag, projectHref, pinned, foldProjects,
    hasVisiblePin,
    links: orderedViews.length > 0 && <SavedLinks views={orderedViews} here={path} heading={sectionButton('views', orderedViews.length)}
      folded={layout.folded.includes('views')} row={drag.row} menu={(key) => menu(key, 'views')} />,
    dialogs: <>
      {picker && <Menu label={picker.title} isOpen anchor={{ current: picker.at }} onOpenChange={(open) => { if (!open) pick(undefined) }} width={245}>
        {items(choices, picker.title === 'Hidden places' ? undefined : pin?.href ?? picker.key)}
      </Menu>}
      {own && <Names names={sectionNames} editor={editor} own={own} close={() => { edit((open) => open === editor ? undefined : open) }} />}
    </>,
  }
}

/** The names that are being typed: the one in the dialog, and any for a section that was removed
    since. What is thrown away in the dialog can come back after it has closed. */
function Names({ names, editor, own, close }: { names: Map<string, string>; editor: Editor | undefined; own: OwnSidebar; close: () => void }) {
  const writing = useDrafts('sidebar')
  const drop = useThrowAway({ ...writing, between: () => ' ' })
  return <>
    <YouWereWriting {...writing} drop={drop} heading="Unsaved name"
      gone={(key) => key === 'new' || key === editor?.key || names.has(key) ? null : 'For a section that was removed.'} />
    {editor && <SectionName {...{ editor, names, own, close, writing, drop }} />}
  </>
}

function SectionName({ editor, names, own, close, writing, drop }: {
  editor: Editor
  names: Map<string, string>
  own: OwnSidebar
  close: () => void
  writing: ReturnType<typeof useDrafts>
  drop: (name: string) => void
}) {
  const { key } = editor
  const current = names.get(key)
  const name = current ?? editor.name
  const field = key === '' ? 'new' : key
  const draft = writing.drafts[field]
  const text = draft?.text ?? name
  const next = text.trim()
  const { pins, layout } = own.sidebar
  const taken = [...names].some(([id, value]) => id !== key && value.trim().toLowerCase() === next.toLowerCase())
  const source = editor.source
  const pin = source && own.favorites.find((one) => one.href === source.href)
  const conflict = key !== '' && current === undefined ? 'The section was removed in another window. Check the sidebar and try again.'
    : source && (source.pin?.id !== pin?.id || source.pin?.folder !== pin?.folder)
      ? 'The link moved in another window. Check its section and try again.' : undefined
  const off = own.off ?? conflict
  const disabled = !next || next === name || taken
  const save = () => {
    if (off !== undefined || disabled) return
    let to = !key ? addPin(own.sidebar, null, null, next, writing.drafts)
      : Object.hasOwn(labels, key) ? { pins, layout: { ...layout, names: { ...layout.names, [key]: next } } }
      : { layout, pins: pins.map((one) => String(one.id) === key ? { ...one, name: next } : one) }
    const folder = to.pins.at(-1)
    if (source && folder) {
      to = pin ? movePin(to, own.favorites, [...own.folders, folder], { what: { favorite: pin.id }, into: folder.id, before: null })
        : addPin(to, source.href, folder.id)
    }
    own.change(to, key ? 'Renamed the section.' : 'Created a section.', () => {
      writing.putAway(field, text, next)
      close()
    })
  }
  const review = useNameReview(current, draft, off, save, () => {
    drop(field)
    close()
  })
  const send = () => { if (off === undefined && !disabled) review.submit() }
  return <Dialog title={key ? 'Rename section' : 'New section'} width={340} isOpen onClose={close} actions={<>
    <Button look="quiet" onPress={close}>Cancel</Button>
    <Button look="primary" isDisabled={disabled} isPending={own.isSaving} off={off} onPress={send}>{review.changed ? 'Review changes…' : key ? 'Rename' : 'Add section'}</Button>
  </>}>
    {review.question}
    <Field label="Section name" autoFocus value={text} onChange={(value) => { writing.write(field, value, name); own.changed() }}
      {...(taken && { error: 'This name is already in use.' })}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isComposing(event)) { event.preventDefault(); send() }
        else event.continuePropagation()
      }} />
    <Refused what="Not saved." isKept>{conflict ?? own.refused}</Refused>
  </Dialog>
}
