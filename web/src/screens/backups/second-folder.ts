import { useRef, useState } from 'react'
import { useStore } from '../../store/hooks.tsx'
import { failed } from './says.ts'

/** Lets the owner choose the folder for the second copy of every backup, in the Mac's own window.
    One way for each place that offers it. */
export function useChooseSecond() {
  const store = useStore()
  const [isChoosing, setChoosing] = useState(false)
  // Not the state: a second press can come before anything is drawn again.
  const isOpen = useRef(false)
  const choose = () => {
    if (isOpen.current) return
    isOpen.current = true
    setChoosing(true)
    store
      .call({ window: { pick_folder: { why: 'Choose where a second copy of your backups goes' } } })
      .then((folder) => {
        if (folder === null) return
        // Waited for, so that a folder chosen after this one is also saved after it.
        return store.call({ owner: { set_second_backup_folder: { folder } } }).catch(() => {
          // The window says what was refused, and why.
        })
      })
      .catch(failed('No folder was chosen.'))
      .finally(() => {
        isOpen.current = false
        setChoosing(false)
      })
  }
  return { isChoosing, choose }
}
