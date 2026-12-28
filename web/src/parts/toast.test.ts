import { expect, test, vi } from 'vitest'
import { toast } from './toast.tsx'

test('a later message that stays leaves the newest passing one in place', () => {
  vi.useFakeTimers()
  const older = vi.fn()
  const gone = vi.fn()
  const action = { name: 'Undo', onPress: () => undefined }
  const close = [
    toast({ text: 'Only way back', action, onlyWayBack: true }),
    toast({ text: 'Changed', action, onGone: older }),
    toast({ text: 'Copied', onGone: gone }),
    toast({ text: 'First notice', stays: true }),
    toast({ text: 'Second notice', stays: true }),
  ]
  try {
    vi.advanceTimersByTime(5_000)
    expect(older).toHaveBeenCalledOnce()
    expect(gone).not.toHaveBeenCalled()
  } finally {
    for (const finish of close) finish()
    vi.useRealTimers()
  }
})
