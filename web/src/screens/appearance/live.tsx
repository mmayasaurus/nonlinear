import { activeScreen } from '../../parts/panes/active.ts'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Ask } from '../../parts/popup.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useSend, useStanding, useStore } from '../../store/hooks.tsx'
import { useChosenLook } from '../../theme/chosen-look.ts'
import { useOwnFonts } from '../../theme/own-fonts.ts'
import type { OwnFont } from '../../wire/OwnFont.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import { PreferencesHead, type Saving, type Written } from '../preferences/head.tsx'
import { useChoice } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import type { SavedLook, WholeLook } from '../yours/made-of.ts'
import { Appearance, type AppearancePart } from './appearance.tsx'
import { useTryOn } from './chosen.tsx'
import type { BadFont } from './fonts.tsx'
import { asKept, asLook, sameAs, themeAlone, usualWhole, withBothSides } from './wear.ts'

const parts: readonly AppearancePart[] = ['colors', 'fonts', 'icons']
/** Above this many bytes a font makes the start of every window slower. */
const BIG = 20 * 1024 * 1024
const none: readonly OwnFont[] = []

/** Preferences, Appearance, with what the store has. */
export function LiveAppearance({ saving, written }: { saving: Saving | undefined; written: Written | undefined }) {
  const store = useStore()
  const undoing = useUndoing()
  const off = useNotNow()
  const [part, setPart] = useChoice<AppearancePart>('part', 'colors', parts)
  const { look, on } = useChosenLook()
  const tryOn = useTryOn()
  const { answer: looks, problem } = useAnswer({ window: 'looks' }, { parts: ['looks'] })
  const saved = useMemo<readonly SavedLook[]>(() => (looks?.saved ?? []).map(({ id, name, look: its }) => ({ id, name, look: asLook(its).look })), [looks])
  const own = looks?.fonts ?? none
  // The list shows each in its own letters. Which of them can't be shown is said once, by the window.
  useOwnFonts(own, store.fetchFile, useStanding().is === 'here')
  const keeping = useSend()
  /** The look as it is when an answer comes. Nothing once this page is closed. */
  const latest = useRef<WholeLook | null>(null)
  useLayoutEffect(() => {
    latest.current = look
    return () => {
      latest.current = null
    }
  }, [look])
  /** Another number each time that the field for the name of a new look is closed. */
  const naming = useRef(0)
  const adding = useAdding()

  // Whatever is refused is said by the window, with the server's reason, and by the head of the page.
  const tell = (text: string) => (events: number[] | undefined) => { undoing.noted(events ?? [], [], text) }
  const set = (to: WholeLook, from: number | null) => {
    undoing.sent(store.send({ owner: { set_look: asKept(to, from) } }, tell('You changed how Nonlinear looks.')).answer)
  }
  const throwAway = (what: TrashId, name: string) => {
    undoing.sent(store.send({ owner: { trash: [what] } }, (events) => { undoing.changed(`Moved “${name}” to Trash.`, events ?? [], []) }).answer)
  }

  // "Use the built-in look" in the Mac's menu leads here. It works while nothing on the page can be read.
  const [wish, setWish] = useChoice('look', 'mine', ['mine', 'built-in'])
  const isWished = wish === 'built-in' && off === undefined
  const toBuiltIn = useEffectEvent(() => {
    setWish('mine')
    const plain = themeAlone({ ...look, theme: usualWhole.theme })
    undoing.sent(store.send({ owner: { set_look: asKept(plain, null) } }, (events) => {
      undoing.changed('Restored the built-in look.', events ?? [], [], 'Undo to restore your previous look.')
    }).answer)
  })
  useEffect(() => {
    if (isWished) toBuiltIn()
  }, [isWished])

  if (!looks) {
    return (
      <div className="prefs" aria-busy={problem === undefined || undefined}>
        <PreferencesHead on="look" saving={saving} written={written} />
        <Scroller label="Preferences, Appearance" className="prefs-scroll">{problem !== undefined && <p role="alert">{problem}</p>}</Scroller>
      </div>
    )
  }
  return (
    <>
      <Appearance
        saving={saving}
        written={written}
        part={part}
        onPart={setPart}
        look={look}
        isSetAnew={isWished}
        on={on}
        saved={saved}
        own={own}
        onWear={tryOn}
        onLook={set}
        // The store keeps it until the server answers, and says so meanwhile.
        onLater={(change) => { set(change(look), on) }}
        onSave={(name, to, then) => {
          const mine = naming.current
          keeping.send({ owner: { save_look: { name, look: asKept(to, null) } } }, (id) => {
            // It has both sides now, and it is the one that is on. But this can come much later, and
            // what somebody chose since stays.
            const now = latest.current && withBothSides(latest.current)
            if (id !== undefined && now && sameAs(now) === sameAs(to)) set(now, id)
            if (naming.current === mine) then()
          })
        }}
        onSaveChanged={keeping.changed}
        onSaveClosed={() => {
          naming.current += 1
          keeping.forget()
        }}
        isSaving={keeping.isSaving}
        saveRefused={keeping.refused}
        onName={(id, name) => {
          undoing.sent(store.send({ owner: { rename_look: { id, name } } }, tell(`Renamed the look to “${name}”.`)).answer)
        }}
        onTrash={({ id, name }) => { throwAway({ kind: 'look', id: String(id) }, name) }}
        onAddFont={adding.add}
        isAddingFont={adding.isAdding}
        fontRefused={adding.refused}
        onFontName={(id, name) => {
          undoing.sent(store.send({ owner: { rename_font: { id, name } } }, tell(`Renamed the font to “${name}”.`)).answer)
        }}
        onFontTrash={({ id, name }) => { throwAway({ kind: 'font', id: String(id) }, name) }}
        off={off}
      />
      <Ask
        title={adding.big.length === 1 ? 'Add this large font file?' : 'Add these large font files?'}
        about={adding.big.map(({ name }) => name).join(', ')}
        anchor={{ get current() { return activeScreen().querySelector('.looks-fonts') } }}
        isOpen={adding.big.length > 0}
        onClose={() => { adding.answer(false) }}
        answers={
          <>
            <Button look="primary" onPress={() => { adding.answer(true) }}>{adding.big.length === 1 ? 'Add the font' : 'Add the fonts'}</Button>
            <Button look="quiet" onPress={() => { adding.answer(false) }}>Don’t add</Button>
          </>
        }
      >
        Font files over 20 MB can slow down startup.
      </Ask>
    </>
  )
}

/** Sends the files of fonts one after the other, also if more come meanwhile. Files of one family are
    one font: the core sees to that. */
function useAdding() {
  const store = useStore()
  const [isAdding, setAdding] = useState(false)
  const [refused, setRefused] = useState<readonly BadFont[]>([])
  /** Those that somebody is asked about, because they are big. */
  const [big, setBig] = useState<readonly File[]>([])
  const waiting = useRef<File[]>([])
  const isBusy = useRef(false)
  const isOpen = useRef(true)
  /** Lets go of the one that is on its way. Once this page is closed, the window tells of it. */
  const letGo = useRef<() => void>(() => undefined)
  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
      letGo.current()
    }
  }, [])
  const send = useCallback(async (files: readonly File[]) => {
    waiting.current.push(...files)
    if (isBusy.current) return
    isBusy.current = true
    setAdding(true)
    const bad: BadFont[] = []
    let added = 0
    for (let file = waiting.current.shift(); file; file = waiting.current.shift()) {
      try {
        const { sha } = await store.sendFile(file)
        const { key, answer } = store.send({ owner: { add_font: { sha, file_name: file.name } } })
        // A no stands on the page beside the name of the file, so the window doesn't say it as well.
        const isMine = (one: { key: number }) => one.key === key
        if (isOpen.current) letGo.current = store.showsItself(isMine)
        try {
          await answer
        } catch (why) {
          if (!isOpen.current) continue
          store.unsaved().find(isMine)?.drop()
          throw why
        } finally {
          letGo.current()
        }
        added += 1
      } catch (why) {
        bad.push({ file: file.name, why: why instanceof Error ? why.message : String(why) })
      }
    }
    isBusy.current = false
    setAdding(false)
    setRefused(bad)
    // The page that would show it is closed.
    if (!isOpen.current) for (const { file, why } of bad) toast({ text: `${file} wasn’t added.`, note: why, wrong: true, stays: true })
    if (added > 0) toast({ text: added === 1 ? 'Added one font file.' : `Added ${String(added)} font files.`, note: 'Look under “Your fonts” in Appearance.' })
  }, [store])
  const start = (files: readonly File[]) => {
    send(files).catch(() => {
      // What went wrong with a file is in `refused` by now.
    })
  }
  const add = (files: readonly File[]) => {
    const large = files.filter(({ size }) => size > BIG)
    const rest = files.filter(({ size }) => size <= BIG)
    if (large.length > 0) setBig((now) => [...now, ...large])
    if (rest.length > 0) start(rest)
  }
  const answer = (yes: boolean) => {
    if (yes && big.length > 0) start(big)
    setBig([])
  }
  return { add, isAdding, refused, big, answer }
}
