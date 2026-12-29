# The map of what waits for what: what a trial showed

**For the owner.** Both packages do what the map needs. React Flow keeps to the strict rules of our page, and a map with thousands of issues moves smoothly. dagre finds the places of 500 issues that hang together in about half a second, beside the page, so the window never stands still. For more than 1,000 in one piece it is too slow and then fails, so those get their places in a simpler way of our own.

Tried on 2026-12-29 in WebKit, with Vite's built page and the server's own policy (`POLICY`), on a busy Mac (load 50 to 80). `@xyflow/react` 13.1.0, `@dagrejs/dagre` 3.1.5.

## React Flow under `style-src 'self'`

- Nothing is refused, with 500 boxes drawn, moved and pressed. It sets its styles through the style object, and its sheet comes in with an import. The one refusal that shows up in a test is Playwright's: it adds a style of its own for a picture.
- 500 boxes are there after 0.1 to 0.2 seconds. Moving takes 17 ms a picture, with `onlyRenderVisibleElements` and without. The slowest picture was 23 ms with it and 166 without, so it is on.
- Its sheet has to lie in a layer below ours: `@layer xyflow` comes first in `theme.css`.

## A box that isn't drawn

With `onlyRenderVisibleElements` a box out of sight isn't in the page. So neither the Tab key nor VoiceOver can get to it. What the map does about it:

- The arrows go by the places and not by what is drawn. The next box is drawn first, then the map moves to it, and then it gets the focus.
- The box with the focus has `dragging: true`. That is the only thing that keeps a box in the page out of sight. It isn't documented (`getNodesInside` in `@xyflow/system`). The test "a box keeps the focus when it is moved out of sight" fails if a new version changes it.
- Each box says in words what it waits for and what it holds up, also if those aren't drawn.
- Without known places for its ends (`handles`), React Flow draws every box once. So each box gets them from the start.

**Not tried:** VoiceOver itself, and two fingers that pinch on a trackpad in the app's own web view.

## dagre in a worker under `worker-src 'self'`

Milliseconds, each twice:

| Issues in one piece | network-simplex | tight-tree | longest-path |
|---|---|---|---|
| 100 | 240, 212 | 234, 179 | 240, 236 |
| 500 | 695, 673 | 561, 564 | 813, 812 |
| 1,000 | 2,132, 2,118 | 1,821, 1,842 | 2,932, 2,820 |
| 1,500 | 2,526 | 2,760 | fails |
| 2,000 | fails | fails | fails |
| 300 in one chain | 96 | 88 | 87 |
| 500 in one chain | 151 | 95 | 71 |
| 1,000 in one chain | fails | fails | fails |

"Fails" is `Maximum call stack size exceeded`: dagre calls itself once for each step. The kinds differ little, so its usual one stays.

- **Up to 1,000 issues in one piece: dagre.** More than that, or if it fails: `simply` in `web/src/screens/map/places.ts`. A test holds that for a chain of 900. Each issue stands as many columns to the right as there are steps before it. It takes 5,000 in one chain. Its lines can cross more often.
- **d3-dag wasn't measured.** It couldn't be installed offline: `get-own-enumerable-keys`, which it needs, isn't in npm's cache.

## All of it together

As `web/tests/map.spec.ts` measures it, 1,000 lines among 5,000 issues are on the screen after 70 to 330 ms. With 3,000 lines it takes 259 to 530 ms, for 3,466 boxes. The window never stood still for more than 33 ms. On a very busy Mac (load 84) the first picture after the first move came late in 7 of 12 fresh pages, after 143 to 628 ms. At a load of 16 to 19 none took over 60. In ten later rounds of 90 pictures each, one picture took 999 ms and one 532, and in the other rounds the slowest took 19 to 56.
