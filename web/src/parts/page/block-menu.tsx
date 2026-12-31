import type { ReactElement } from 'react'
import { addColAfterCommand, addColBeforeCommand, addRowAfterCommand, addRowBeforeCommand, moveColCommand, moveRowCommand } from '@milkdown/kit/preset/gfm'
import { deleteColumn, deleteRow, deleteTable, selectedRect } from '@milkdown/kit/prose/tables'
import type { Command } from '@milkdown/kit/prose/state'
import { callCommand } from '@milkdown/kit/utils'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../menu.tsx'
import { codeOff, indent, isInTable, kindOf, moveBy, outdent, removeBlock, turnInto, type Kind } from './commands.ts'
import { kinds } from './insert-menu.tsx'
import type { OpenedPage } from './milkdown.ts'

interface BlockMenuProps {
  page: OpenedPage
  /** Where the block begins. The cursor is in it as soon as the menu is open. */
  pos: number
  button: ReactElement
  isOpen: boolean
  /** As it opens, the cursor goes into the block. */
  onOpenChange: (isOpen: boolean) => void
  /** Back to the text. */
  onDone: () => void
}

/** What can be done with a block, behind its grip. */
export function BlockMenu({ page, pos, button, isOpen, onOpenChange, onDone }: BlockMenuProps) {
  const { view } = page
  const { state } = view
  const run = (command: Command) => () => {
    page.run(command)
    onDone()
  }
  const kind = kindOf(state)
  const inTable = isInTable(state)
  const inList = kind === 'list' || kind === 'numbers' || kind === 'boxes'
  return (
    <Menu label="Change this block" width={230} side="bottom start" button={button} isOpen={isOpen} onOpenChange={onOpenChange} returnTo={() => view.dom}>
      {inTable && <TableLines page={page} onDone={onDone} />}
      {kind !== undefined && (
        <SubMenu label="Turn into" icon="text">
          <MenuSection label="Turn into" value={kind} onChange={(to: Kind) => { run(turnInto(to))() }}>
            {kinds.map((one) => <MenuItem key={one.kind} id={one.kind} icon={one.icon} off={one.kind === 'code' ? codeOff(state) : undefined}>{one.words}</MenuItem>)}
          </MenuSection>
        </SubMenu>
      )}
      {!inTable && <MenuItem off={moveBy(-1)(state) ? undefined : 'It’s already first'} right="⌥⇧↑" onAction={run(moveBy(-1))}>Move up</MenuItem>}
      {!inTable && <MenuItem off={moveBy(1)(state) ? undefined : 'It’s already last'} right="⌥⇧↓" onAction={run(moveBy(1))}>Move down</MenuItem>}
      {inList && <MenuItem off={indent(state) ? undefined : 'There’s no list item above this one.'} right="⌘]" onAction={run(indent)}>Indent</MenuItem>}
      {inList && <MenuItem off={outdent(state) ? undefined : 'Can’t unindent this item'} right="⌘[" onAction={run(outdent)}>Unindent</MenuItem>}
      <MenuRule />
      <MenuItem icon="trash" onAction={run(inTable ? deleteTable : removeBlock(pos))}>{inTable ? 'Delete table' : 'Delete block'}</MenuItem>
    </Menu>
  )
}

const HEADER = 'The first row is the header'

/** The row and the column that the cursor is in. */
function TableLines(props: { page: OpenedPage; onDone: () => void }) {
  return (
    <>
      <SubMenu label="Row" icon="list"><RowLines {...props} /></SubMenu>
      <SubMenu label="Column" icon="board"><ColumnLines {...props} /></SubMenu>
    </>
  )
}

function useTable({ view, ctx, run }: OpenedPage, onDone: () => void) {
  const does = (command: Command) => () => {
    run(command)
    onDone()
  }
  const call = (...how: Parameters<typeof callCommand>) => () => {
    callCommand(...how)(ctx)
    onDone()
  }
  return { ...selectedRect(view.state), does, call }
}

/** What can be done with the row that the cursor is in. */
export function RowLines({ page, onDone }: { page: OpenedPage; onDone: () => void }) {
  const { top, map, does, call } = useTable(page, onDone)
  const isHead = top === 0
  return (
    <>
      <MenuItem off={isHead ? HEADER : undefined} onAction={call(addRowBeforeCommand.key)}>Add row above</MenuItem>
      <MenuItem onAction={call(addRowAfterCommand.key)}>Add row below</MenuItem>
      <MenuItem off={isHead ? HEADER : top === 1 ? 'It’s already first' : undefined} onAction={call(moveRowCommand.key, { from: top, to: top - 1 })}>Move row up</MenuItem>
      <MenuItem off={isHead ? HEADER : top === map.height - 1 ? 'It’s already last' : undefined} onAction={call(moveRowCommand.key, { from: top, to: top + 1 })}>Move row down</MenuItem>
      <MenuRule />
      <MenuItem off={isHead ? HEADER : map.height === 2 ? 'A table needs one row' : undefined} onAction={does(deleteRow)}>Delete row</MenuItem>
    </>
  )
}

/** The same for its column. */
export function ColumnLines({ page, onDone }: { page: OpenedPage; onDone: () => void }) {
  const { left, map, does, call } = useTable(page, onDone)
  return (
    <>
      <MenuItem onAction={call(addColBeforeCommand.key)}>Add column to the left</MenuItem>
      <MenuItem onAction={call(addColAfterCommand.key)}>Add column to the right</MenuItem>
      <MenuItem off={left === 0 ? 'It’s already first' : undefined} onAction={call(moveColCommand.key, { from: left, to: left - 1 })}>Move column left</MenuItem>
      <MenuItem off={left === map.width - 1 ? 'It’s already last' : undefined} onAction={call(moveColCommand.key, { from: left, to: left + 1 })}>Move column right</MenuItem>
      <MenuRule />
      <MenuItem off={map.width === 1 ? 'A table needs one column' : undefined} onAction={does(deleteColumn)}>Delete column</MenuItem>
    </>
  )
}
