import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { nameOf } from './said.ts'

// Words that somebody wrote on a canvas, and whose field isn't there anymore.

/** The draft of why nobody needs to make a screen anymore: for this screen and this request. */
export const stopDraft = (thing: number, request: number | undefined) => `stop ${String(thing)} ${String(request ?? 0)}`

/** What only stands in a field. The other drafts of a canvas are places and choices. */
export const isWords = (name: string) => /^(?:note|talk|ask|send|pick why)$|^(?:part|hand|stop|build|issue) /.test(name)

/** Where these words were written, once that place has gone: the screen came or somebody else was asked, or another
    design is picked by now. Nothing while they still have their field. `isOpen`: a window about the picked design is
    open or on its way, and has its words. */
export function lostPlace(name: string, text: string, { things, canvas: { picked, picked_issue: filed }, isOpen }: {
  things: readonly CanvasThing[]
  canvas: Pick<CanvasRow, 'picked' | 'picked_issue'>
  isOpen: boolean
}): string | null {
  const stop = /^stop (\d+) \d+$/.exec(name)
  if (stop) {
    const thing = things.find(({ n, gone }) => !gone && n === Number(stop[1]))
    const mark = thing?.screen
    if (thing && mark?.html === null) {
      if (mark.waits_for !== null && stopDraft(thing.n, mark.request) === name) return null
      // These very words were the reason. They are put away in a moment.
      if (mark.ended?.by === 'owner' && mark.ended.why === text.trim()) return null
    }
    return `as the reason to stop waiting for ${thing ? `“${nameOf(thing, undefined, false).name}”` : 'a screen'}`
  }
  const build = /^(build title|build text|issue pick) (\d+)(?: (\d+))?$/.exec(name)
  if (!build || isOpen) return null
  const [, what, thing, version] = build
  // A title goes with the design, and a description with its version.
  if (filed === null && picked?.thing === Number(thing) && (version === undefined || Number(version) === (picked.kept?.version ?? 0))) return null
  return `in the ${what === 'build text' ? 'description' : 'title'} of an issue for a picked design`
}
