import type { CanvasThing } from '../../wire/CanvasThing.ts'

/** A picture of a working screen that an agent wrote, for "Save as…", "Send to…" and what goes along in a
    chat. `null`: this thing is drawn, and Excalidraw makes its picture. There are no working screens yet:
    whoever builds them answers for them here, and nowhere else. */
export const pictureOfScreen: (thing: CanvasThing, scale: 1 | 2) => Promise<Blob> | null = () => null
