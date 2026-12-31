# The trial of the canvas

2026-12-30, with Excalidraw 0.18.1, the newest release, React 19.3.1 and Vite 8.4.6. Tried in Playwright's WebKit, on the built gallery, which gets the server's policy letter by letter. The app's own web view was not tried. "Try it", hidden windows, frames and listening agents weren't part of this.

**Yes: it draws, loads its fonts from our own files, and makes a PNG under our policy as it is.** Nothing in the policy had to change.

| Question | Answer |
|---|---|
| What does the policy stop? | Nothing. The only two lines in the console were for the style sheet that Playwright adds for a screenshot. No other style, script, font, picture or address was refused, also with its menus, its color picker, its help and its search open. |
| What does it keep in the browser? | Nothing. `localStorage`, `sessionStorage`, `indexedDB` and cookies were empty after drawing. In its code only the windows for AI, Mermaid and publishing a library write there, and a canvas opens none of them. |
| Fonts | Excalifont, Nunito, Lilita One, Comic Shanns, Cascadia and Virgil came from `/assets/canvas/fonts/`. Chinese and emoji are drawn in the Mac's own letters, so its 12 MB of Xiaolai stay out. Liberation Sans stays out too: it is under the GPL. |
| What else did it ask for? | Nothing. It names `esm.sh` as the second place of each font, and the addresses of its makers and of players for videos. `web/scripts/canvas-parts.ts` takes them out while building, and stops the build if a new version hides them somewhere else. |
| Its Mermaid | Left out with npm's `overrides` (`web/no-mermaid/`). The path there is seen from Excalidraw's folder, so it is `file:../../../no-mermaid`. `sass`, which it lists and never loads, can't be left out in the same way: npm crashes. It doesn't ship. |
| Known holes | It pins `nanoid` 3.3.3, which has four. An override gives it 3.3.20. |
| Size | 965 kB for its part, 298 kB packed, loaded once a canvas opens. Its other languages and its cutting of fonts for SVG, 1.8 MB, are left out. |
| 2,000 things | Their short form becomes whole shapes in 7 ms, and the first picture took 23 ms. While one was dragged with all of them in sight: 17 ms for each picture, 26 at most. That was measured over five pictures only. Not tried with 30 pictures. |

## Which of our keys it takes

While the drawing has the focus, Excalidraw keeps these from the window: ⌘K (for a link), ⌘F (its search), ⌘Z, ⌘A, ⌘O, ⌘S and G. These opened windows of its own: `?` (its help, with links to its makers), ⇧⌘E (saving a picture) and ⌘⌫ (clearing everything). ⌘/, ⇧⌘P, C, N, `/`, F6 and Tab reach the window as well.

So `canvas.tsx` hears the keys first. ⌘K and `?` go on to the window. What would open one of its windows does nothing. ⌘Z stays its own: it takes back only what was drawn here. All other letters are the tools of the canvas, and don't reach the window.

## What its source says, and the plan didn't know

- **`reconcileElements` can't be used.** It keeps the shape with the higher `version`. Excalidraw counts one up at every step of a drag, and the core one for each change it saves. After a drag, an agent's next change would look older and be dropped without a word. So `sync.ts` goes by the numbers of the core's changes.
- It calls `onChange` at every picture that it draws, and draws one whenever it gets a new prop. Whoever gives it a new function or object each time gets an endless loop (React error 185).
- Until `isLoading` is over it puts its own empty drawing over whatever it was given.
- A frame in the short form needs a list of its `children`, or `convertToExcalidrawElements` throws.
- Dropping a `.excalidraw` file, or a PNG or SVG that has a drawing hidden in it, replaces everything on the canvas. So a drop is taken by us.
- A picture is made smaller before its file gets a name, except by `generateIdForFile`. Ours come in by our own way, whole, and its picture tool is off.
- Texts are measured when they are made. Before their font is there they get the wrong width and are cut off.
