# Stage 4: make it yours. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner decides how Nonlinear looks and how it shows the work: own colors that stay readable, a font for each part, three icon sets, four more ways to see the same issues, views and fields of their own, and a way in from any app on the Mac.

**Architecture:** Nothing here is a second truth. A look is a set of values for the color and font names that 1b already uses: 17 colors, 7 fonts, one icon set. A view is a filter plus a layout over the same rows: every layout gets its rows from 1b's `arrange` and changes them through 1b's `edit`, which takes many issues at once, each with its own values. The core learns a few new things (start dates, snooze, own fields, saved views with favorites and reactions, looks with their fonts), and every rule about them lives there. The Mac parts stay behind 1b's `Desk`, so the page still can't reach the Mac.

**Tech Stack:** as in 1b, and: colorjs.io 0.7, @xyflow/react 13.1 (React Flow), @dagrejs/dagre 3.1, the Mac’s RegisterEventHotKey, skrifa 0.50.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.9, 1.10, 2.1, 2.5, 2.11 and 2.13 (stage 4). It builds on `2026-12-26-stage-1b-the-window.md`, mainly its Tasks 3, 4, 5, 7, 8, 9 and 12, and on lane E in `README.md` beside this file. The look: `docs/mockups/yours.py` (being drawn since 2026-12-26; it takes the place of the Appearance page in `more.py`) and `kit.py`. Features: the rows marked 4 in `docs/linear-parity.md`.

**In plain words, for the owner:** you get the Appearance page you were shown. You can change any color, and Nonlinear tells you if something gets hard to read and can fix it for you. Each part of the app can have its own font, also one you add yourself. You can see your issues on a calendar, in a table, on a timeline, and on a map that shows what waits for what. You can keep views you like, add fields of your own, and put an issue away until a date. From any app on your Mac, one key combination opens a small window where you write down a new issue or find an old one.

## Held against the code on 2026-12-26
Read: `web/src/{theme,icons,parts}` and `web/tests/look.spec.ts` as they are on the branch of 1b's Task 8, the pages of Preferences, the list and board, the core with undo and trash, and the app. None of that was merged when this was written, so look again before starting. For Tasks 7a and 7b that was done on 2026-12-28, and the two rows about a theme and about contrast, and the tasks themselves, say how it is now.

| What | How it is now | What this stage has to open up |
|---|---|---|
| **A theme** | Two blocks in `theme/themes.css`, `[data-theme='<id>-light']` and `-dark`, each with all 17 colors and `color-scheme`; one line in `themes` in `palettes.ts`. `<html data-theme>` wears it. Nothing in the page counts on there being eight blocks. The server writes `data-theme` into the page before anything runs, and only names that it knows: `THEMES` in `crates/server/src/look.rs` | A new built-in theme needs all three: two blocks, one line, and its id in `look.rs` at the same place in the list. `web/scripts/look.test.ts` fails if one is forgotten. Own colors have no block: they go onto `<html>` as style properties (Task 8b) |
| **Contrast** | `contrast` and `mixed` in `theme/contrast.ts`. The rules stand inside of `themes.test.ts`: 42 pairs at 4.5 to 1, 24 at 3 to 1, and 4 for mixed colors (bars in charts, grips), 70 in all. Counted again on 2026-12-28: the same | The rules come out of the test into `theme/rules.ts`, so that the test, the page and "Fix it for me" go by one list (Task 7a). The 38 pairs of this plan's first version are out of date |
| **A font** | The seven jobs are there as `--font-app`, `-head`, `-side`, `-list`, `-docs`, `-button`, `-code` in `theme/fonts.css`. Only the font of the whole app can be chosen (`fonts` in `fonts.ts`, `data-font`). A file is only fetched once a letter is drawn with it | Choosing for each job. **No screen uses `--font-list` yet**, so "Issue lists and cards" would change nothing. Atkinson Hyperlegible Mono ships and can't be chosen anywhere (Task 8b) |
| **An icon** | One path for each of 56 icons in `icons/icons.ts`, drawn by `Icon`. The three layers of the drawing (`body`, `det`, `line` in `kit.py`) were joined into one | Stamp and Yarn need the layers apart (Task 8a). Looked at again on 2026-12-28: still 56, and the layers in `kit.py`, one after the other, give each of them back letter for letter. `--ko` is right behind every icon that the gallery shows, 1,212 of them. **Without a word from anybody it is `--panel`, although the window itself lies on `--side`,** so whatever stands there without a page around it has to say `--side` |
| **The look** | `Look { theme, mode, font }`, `worn` and `useLook` in `theme/look.ts`. It comes from the preferences and is given back whole by `PreferencesLook`, where the row height is beside it | It grows by icons, fonts and own colors. `look.ts` is changed, not created |
| **Keeping it** | `WindowOp::SetPref`, free JSON up to 200 KB; the history says only which one. The core refuses to take back a setting | A look is checked by the core before it is kept (Task 6). "Undo" on the page gives the look from before again |
| **`Filter` and `View`** | In TypeScript only, `screens/issues/view.ts`, kept as the preference `view.<place>`. `arrange(rows, view, today, known)` | They aren't in `crates/wire`. Task 5 writes them there, in exactly this form |
| **Files that must stay** | `FileTable` in `files.rs` names every table with a stored file, for the backups; `backup_needs.rs` reads them by their index, and `needed` in `sent.rs` asks it for the clearing. `IS_NAMED` there ends the note that a file was only sent | Fonts need a line in `FileTable`, in `files_in_use` and in `IS_NAMED` (Task 6) |
| **From the app to the page** | `go` in `crates/app/src/app.rs` sends the event `nonlinear:go` with an address, by `eval`. It works, and the app's tries go over it | One row less for the trial (Task 2). "Use the built-in look" goes the same way |

**The licenses, looked at on 2026-12-26, at the makers' own places.** All can stay, and what we do with them is allowed.

| What | License | What we do, and whether it may be |
|---|---|---|
| Atkinson Hyperlegible Next and Mono, Inter, Lexend, Literata, Nunito, Shantell Sans, JetBrains Mono | SIL Open Font License 1.1, each in its maker's repository today (`OFL.txt`, for Inter `LICENSE.txt`). Seven of the eight texts are letter by letter ours; JetBrains' differs only in the address where the license can be read | Put them into the app and hand them to the page: allowed, also in software (its FAQ 1.3 and 1.4, `openfontlicense.org/ofl-faq`), if the copyright, the notice and the text of the license come along (FAQ 1.20). They do: beside each file, and on the app's page "Licenses". Not allowed: selling a font by itself |
| Lexend | The same, with the reserved name "RevReading Lexend" | A changed file may not have that name. We ship the maker's file unchanged. So no cutting it smaller and no other format for it, or for any other |
| "Your Mac's own font" | Apple's, on the Mac already | Nothing of it is shipped: the page only says `system-ui` |
| Fonts that the owner adds | Whatever each one says | They stay in the data folder and in the backups, and go to the owner's own phone. Beside the button: "Only add fonts you may use." |
| Pencil, Stamp, Yarn | Ours, drawn in `kit.py`, under this repository's MIT license | Nothing comes from anybody else's icon set |
| colorjs.io 0.7.1, @xyflow/react 13.1.0, @dagrejs/dagre 3.1.5 | MIT (npm registry, and each repository's `LICENSE`). | Allowed. React Flow asks for its small credit to stay visible, so it stays. |
| skrifa 0.50.0 | MIT or Apache-2.0 (crates.io). The newest | Allowed |

## The short design
### What you get, and how it works
1. **Looks.** A *look* is everything on the Appearance page together: theme, light or dark, row height, icons, seven fonts, own colors. Own colors are kept for each theme and for light and dark apart. Trying another theme and coming back brings them back. (In the first drawing, choosing a theme throws them away. We don't do that.)
   **One thing is saved under a name: a look.** It stands with a star among the themes and shows its own colors, light and dark. (The drawing also has "From these colors", which keeps only the colors. That is a second thing to understand, and whoever drew it suggests to leave it out. See point 3 of the owner's.)
   **Every look has a dark side too.** Whoever colors one side and saves it gets the other side worked out from it, and can change it.
2. **The readability check.** It uses the international rules: text has a contrast of at least 4.5 to 1, marks and edges that say something at least 3 to 1, neither rounded (WCAG 2.2, 1.4.3 and 1.4.11, `w3.org/TR/WCAG22`). It goes by the same list of rules as the test for the built-in themes, `theme/rules.ts`. The first drawing looks at 14 pairs only. "Fix it for me" changes only the text and marks that can't be read, keeps their hue, and moves them as little as possible. Only if that isn't enough does it move the backgrounds, and then it says so. "Keep them" is there too.
3. **Four more layouts** beside list and board: calendar, table, timeline, map. Filter, grouping and sorting stay as they are when you switch. *(See [One page, several plans](2026-12-28-one-page-several-plans.md): all six views sit behind the view switcher inside a project's `Issues` tab so a project header stays at most six tabs.)*
4. **Own fields.** Text, number, date, checkbox, one choice, several choices, person, link. They show on the issue, in filters, in the table, in briefs and in `non`.
5. **Snooze.** An issue is out of sight until a date, until something happens on it, or until you bring it back ("No date"). Its status stays what it was.
6. **Saved views and favorites** in the sidebar, favorites in folders. **Tabs** in the window, each with its own way back. **Reactions** on issues and comments.
7. **On the Mac:** the menu bar icon lists what waits for you, and a key combination opens the small window over any app.

### Every view with 5,000 issues
| View | What is drawn | What keeps it quick |
|---|---|---|
| Table | about 40 rows, and only the columns in sight | React Aria's `TableLayout` draws only what is visible, both ways (`react-aria.adobe.com/Virtualizer`) |
| Calendar | at most 6 weeks, 3 issues a day, then "12 more" (a project's band needs the room of a fourth) | Issues are sorted into days once; the list of issues without a date draws only what is visible |
| Timeline | about 40 rows with one bar each | As the table. The bar's place is plain arithmetic |
| Map | only issues that wait for others or are waited for, 500 in one piece at first. "Draw all of it" goes on, and says "This can get slow" | The places are worked out beside the page, in a *worker*, so the window never stands still. "4,100 issues have no links" is said, not drawn |

### Open choices
| Choice | Ways, and what each costs | Pick |
|---|---|---|
| Which color rule | **WCAG 2.2:** a standard, and easy to test; criticized, above all for dark themes (`colorjs.io/docs/contrast`). **APCA:** newer; not part of WCAG 2.2, and its own package has a licence that isn't on our list | WCAG, as `theme/contrast.ts` does it already |
| Choosing a color | The browser's own color field: nothing to build, but it would need a trial in the Mac's web view. **React Aria's ColorPicker:** an area, a slider and a field for `#rrggbb`. It is in the version that we have (react-aria-components 1.23.0: `ColorPicker`, `ColorArea`, `ColorSlider`, `ColorField`, `parseColor`), so no package comes in for it | React Aria |
| Working with lightness | React Aria's colors know RGB, HSL and HSB only. In those, two colors of the "same" lightness look differently light, so a mended color would change more than it has to. **colorjs.io:** has OKLCH. Only `colorjs.io/fn` is imported, so that little of it ends up in the page | colorjs.io |
| Font files | Any kind: needs a way to unpack each. **TTF and OTF:** what font sites hand out, and we can read weight and name | TTF and OTF. Above 20 MB it says "A big font makes every start slower" and takes it after a press |
| Timeline shows | Projects only, as Linear's does (`linear.app/docs/timeline`): simple. **Projects with their issues inside:** more to draw, but agents' work happens in issues | Both, issues folded in |
| Length of the longest chain (the "critical path") | Estimates: come in 9a. Planned days: wrong while most issues have no dates. **Steps:** always true | Steps, with a switch to planned days |
| Tabs | The Mac's own window tabs: each is a window with a page of its own in memory. **Our own:** one page, more to build, can be pinned, and can be tested in a browser | Our own |
| Menu bar | **A plain Mac menu** that opens the right place: light, works with VoiceOver. A small window to answer in: a second page, and a slip of the hand is an answer | The menu |
| The key combination | Tauri’s global shortcut plugin adds a dependency and uses global-hotkey 0.8. The Mac already offers exclusive registration for ordinary keys. | RegisterEventHotKey on the main thread, followed by a test press. No keyboard tap or new page permissions. |

**Pieces that exist already,** looked at on 2026-12-26 (versions and licences from the npm registry and crates.io). A piece has to have a free licence, load nothing from the internet, work under 1b's page policy (`style-src 'self'`: no styles added by code) and work with the keyboard alone.

| Piece | Take or leave |
|---|---|
| elkjs 0.12 (places for a map) | Leave: EPL-2.0 or GPL-3.0, neither is on our list |
| @dagrejs/dagre 3.1.5 (the same) | **Take.** MIT, released this month. Slow on big graphs: 175 ms for 500 issues, 3 s for 1,441, measured by a contributor (its pull request 554, not merged). So: pieces of 500 at first, in a worker |
| d3-dag 2.0 (the same) | Second choice. MIT, takes dagre's calls. By its own page its "fast" setting is about 4 times quicker than dagre and its normal one 2 times slower. The trial measures it too |
| React Flow 13.1 (moving about on a map) | **Take.** MIT. Every box can be reached by keyboard and comes into view (`reactflow.dev/learn/advanced-use/accessibility`). It asks for its small credit to stay visible, so it stays |
| FullCalendar 7.2, react-big-calendar 1.20, Schedule-X 4.9 | Leave. All MIT. FullCalendar adds its styles by code (documented for version 6), and its accessibility page says nothing about dragging by keyboard. A month is 42 boxes, and 1b already drags between lists with React Aria |
| AG Grid Community 37 | Leave. MIT, and editing in cells is free. But it is 26 MB unpacked, adds its styles by code unless told otherwise, and has a look and keys of its own beside ours |
| TanStack Table 9.3 | Leave. MIT. It sorts, filters and groups, which `arrange` does |
| SVAR React Gantt 2.8, Frappe Gantt 1.4, vis-timeline 8.8 | Leave. All free at the core. SVAR's free part has no grouping, no tasks without dates and no today line; those cost money. Frappe and vis-timeline draw into an element of their own, outside React, so parts, keys and pickers would be built twice |
| Frimousse 0.4 (emoji picker) | Leave: gets its data from the internet unless told otherwise. The existing picker searches a short list of emoji and names in the window |

### What it won't do
- It never refuses a color. It warns, and the warning itself is always drawn in readable colors.
- It doesn't guess when something will be finished, and moves no dates by itself.
- Saved views aren't shared with other people yet. With 9f a view that belongs to a project goes along with it, and one's own stay one's own; one can be sent as a file (9e, Task 10d). "Shared" means: your agents can list a view by its name, and you can copy it as text. The phone gets your look, your fonts and snooze, but not the four new layouts. Views and favorites from Linear stay in the practice copy's records; they aren't translated.
- The small window never reads what is marked in another app. That would need the Mac's strongest permission.

## What only the owner can decide
Each has a recommendation, and what happens if nothing is said.

1. **The drawings,** in five groups: Appearance (colors, fonts, icons); calendar and table; timeline and map; saved views and tabs; the menu bar and the small window. Each is built only after your yes.
2. **How many themes?** Answered: six. To the four come the two that are drawn, Marigold (warm paper, plum and brass) and Sea Glass (green water and coral), and no more for now. A later one is cheap: a theme is one small list of colors for each side.
3. **One thing to save, or two?** "Save as a look" keeps colors, fonts, icons and row height together. "From these colors" would keep only the colors, as a theme of your own. Recommended: only looks. One thing to understand instead of two. *If you say nothing: only looks.*
4. **Should what you color get its dark side by itself?** Recommended: yes. You color one side, Nonlinear works out the other one in the same colors, and you can change it. *If you say nothing: yes.*
5. **May a color stay hard to read if you want it so?** Recommended: yes. Nonlinear warns you and offers to mend it, and never forbids it. The warning itself can always be read, and the Mac's menu has "Use the built-in look". *If you say nothing: yes.*
6. **May agents fill in your own fields?** Recommended: yes, with a switch on each field, but never over a value you set yourself. *If you say nothing: that.*
7. **Should a snoozed issue come back early when something happens on it?** Recommended: yes, with a line in the inbox that says why. *If you say nothing: yes.*
8. **The key combination.** Recommended: `⇧⌥⌘N`. It isn't in Apple's list of Mac shortcuts (`support.apple.com/102650`). *If you say nothing: it stays off.*
9. **Titles in the menu bar's list?** Somebody looking over your shoulder could read them once the menu is open. Recommended: yes, with a switch to show only the number. *If you say nothing: titles.*
10. **With favorites in the list at the left, "On shift now" becomes one line of faces.** Recommended: yes, and a press on it opens the full list. *If you say nothing: that, but only for whoever has favorites.*

Nothing in this stage opens a new way to the internet, costs anything or starts an agent, so nothing needs a separate yes before it goes live. Once your phone is in, your look and your fonts reach it through stage 2's door, sealed like everything else.

## Global Constraints
Those of 1b, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). Past a number of ours it goes on after one sentence. A number stays only where it is a fact, with its measure beside it.
- **A look can't lock the owner out.** The Appearance page's own warning and buttons stand in an element with `data-theme` of a built-in theme, so they have its colors and the usual font (both hang on that attribute). It sets `color` and `font-family` again, because what `body` worked out is handed down otherwise. It opens no menus and no tooltips: those hang on the page and wear the owner's look. And the Mac's menu has "Use the built-in look".
- **Font files never enter the repository,** and are kept, backed up and put in the trash like every file. Beside "Add a font file" it says: "Only add fonts you may use."
- **Our own code sets styles only through the style object,** never as text: the page's policy refuses `style="…"` in HTML and every `<style>` but one (`POLICY` in `crates/server/src/pages.rs`).
- **Tables change only by new numbered files.** The number is given when the pull request is merged (rule 3 in `README.md`). Below they are called `NNNN_….sql`.
- **A reaction is never an answer, a proof or a permission.** Agents see it as what it is.
- **What goes from the app to the page** is one of a fixed list of words, or an address made of IDs. Never text.
- **Nothing asks for Accessibility, Input Monitoring or "System & App Protection Override"** (its name since macOS 27.3, Apple's release notes). If something seems to need it, stop and ask the owner.
- New pinned versions: colorjs.io `0.7.1`, @xyflow/react `13.1.0`, @dagrejs/dagre `3.1.5` (all MIT), skrifa `0.50.0` (MIT or Apache-2.0). `@internationalized/date` (Apache-2.0, 3.12.4) is there already.

## Review Focus
1. **Colors where nothing can be read,** such as a white page beside a black sidebar, or a middle gray. "Fix it for me" ends, and ends readable. Pinned in Task 7b.
2. **A font file that is broken, huge or not a font,** and one that is in use when it is put in the trash. The app stays readable. Pinned in Tasks 6 and 8b.
3. **Many things changed at once,** some of which moved on meanwhile: 12 issues dragged to another week while an agent finishes one. All or none, and it is named. Pinned in Tasks 3 and 11.
4. **An agent that tries to replace a field value the owner has set.** It is told plainly, exit 2, and isn't held up. Pinned in Tasks 3 and 4.
5. **The key combination while the Mac shows something in full screen,** the disk is gone, or another app has the keys. What was typed is never lost. Pinned in Tasks 2 and 16.

## File Structure
```
crates/wire/src/      yours.rs (saved views, fields, snooze, favorites and reactions)  looks.rs
crates/core/src/      snooze.rs own_fields.rs views_saved.rs favorites.rs reactions.rs looks.rs fonts.rs
crates/core/src/migrations/  0003_issue_starts.sql 0006_looks.sql 0007_triage.sql 0010_saved_views.sql 0011_snooze.sql 0012_reactions.sql 0013_own_fields.sql
crates/server/src/    tabs.rs   (pages.rs: the look comes with the page)
crates/app/src/       hotkey.rs mac.rs waiting_menu.rs        crates/non/src/  args.rs commands.rs
web/src/theme/        rules.ts blocks.ts derive.ts fix.ts own-fonts.ts    changed: look.ts fonts.ts palettes.ts themes.css
web/src/icons/        ink.tsx (one drawing, three inks)         changed: icons.ts icon.tsx
web/src/screens/      appearance/ table/ calendar/ timeline/ map/ views/ fields/ tabs/ quick/
web/src/screens/issues/cases.json   one list of filter cases, read by Rust and by TypeScript
docs/notes/stage-4-trial.md, docs/notes/stage-4-results.md
```

## What can run side by side
```
1 drawings ───────────────┐ (each screen waits for its own drawing only)
2 trial ──────────────────┤
3 plans ─ 6 looks ─ 4 own fields ─ 5 views, favorites, reactions      one after another: all change the tables
7a rules, themes ─ 7b own colors ─┐
8a icon sets ─────────────────────┴ 8b wearing a look (after 6) ─ 8c the Appearance page
          9 screens for 4 and 5 ·  10 table (after 4)  ·  11 calendar  ·  12 timeline  ·  13 map (after 3)
14 tabs ─ 15 menu bar ─ 16 small window                                all change the app's menu
                                                                      ──▶ 17 prove it
```

**Who builds what:** one *core builder* (3, 6, 4, 5), one *look builder* (7a to 8c), one or two *view builders* (9 to 13), one *Mac builder* (2, 14 to 16). Together with the other stages never more than four at once.

**What doesn't wait for 1b's screens,** because it touches nothing that they need:

| Piece | What it touches | What it waits for |
|---|---|---|
| 1, drawings | `docs/mockups/` | nothing |
| 2, the trial | the scratch folder, one note | a quiet Mac; for the parts in the app, 1b's Task 7 on main |
| 7a, rules and themes | `web/src/theme/` | 1b's Task 8 on main; for the two new themes, the owner's yes |
| 7b, own colors that can be read | new files in `web/src/theme/`, one package | 7a |
| 8a, icon sets | `web/src/icons/`. `<Icon name="…">` stays as it is, so no screen changes | 1b's Task 8 on main |
| 6, only the reading of a font file | one new file, `crates/core/src/fonts.rs`, one package | nothing |
| 11, 12, 13, only their pure functions | new files | 1b's Task 9 on main (`arrange` and its `Group`) |
| 15, only `lines` | one new file in `crates/app` | 1b's Tasks 7 and 12 on main |

The core tasks wait for 1b's Task 20, because from then on tables change by numbered files. 8b and 8c wait for 1b's Tasks 8 and 17: they change what those build.

**Beside stages 2 and 3 and the canvas.** Checked against the first versions of their three plans on 2026-12-26; check again before starting.

| Shared place | Who else touches it | How |
|---|---|---|
| `migrations/`, `core/src/{rows,store}.rs`, `wire/src/{rows,call}.rs`, the generated `web/src/wire/` | 2, 3, canvas | One open pull request with a table change at a time, over all stages. The generated files are made again, never merged by hand |
| `screens/issues/` with `view.ts` and `arrange.ts` | 3 (its marks on cards, and four filters such as "Ready to merge") | Tasks 4 and 5 extend the existing filter choices in the window and match the same fields by ID in the core. The phone has screens of its own |
| `screens/{shell,issue,inbox,preferences}/`, `parts/`, `keys.ts`, `core/src/inbox.rs` | 2 (following, "Notices at night", its Tasks 4 and 11), canvas (its entry in the sidebar) | Tasks 3, 9 and 14 go in before or after stage 2's Tasks 4 and 11, never beside them |
| `core/src/{claims,next,files}.rs`, `non/src/{args,commands,mcp}.rs`, `help.txt` | 3 (pausing, `start`, `pr`, the old command), canvas (its commands, the list of files in use) | Task 3 and stage 3's pausing one after the other. New commands in files of their own, one line each in the list |
| `app/src/{menu,windows}.rs`, `server/src/desk.rs`; `wire/src/phone.rs`, `core/src/{phone_copy,phone_mail}.rs`, `web/src/phone/` | canvas; 2 | Additions only. Task 6's Step 3 waits until 2 has merged them |
| `theme/`, `icons/` | 1b's screens read them, and since 2026-12-26 they belong to nobody | Small pull requests of their own, and no name that a screen uses changes |
| `screens/preferences/look.tsx` | 1b's Task 17 | Task 8c after it |
| `docs/mockups/*.py`, `package-lock.json`, `Cargo.lock`, `linear-parity.md` | all | Small, own pull request, first come |

### Task 1: Correct this plan, and draw what isn't drawn yet
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`
- [x] **Step 1: Read this plan against the code, and correct it.** Done on 2026-12-26 for the look ("Held against the code"), and for the names that the other tasks use. Again, briefly, once 1b is merged: `usePref`, the shell and the inbox weren't there yet. Names that 1b chose win over names here.
- [ ] **Step 2: The Appearance page.** Drawn (`docs/mockups/yours.py`): `LookColors`, `LookFaint`, `LookFixed`, `LookFonts`, `LookIcons`, `LookMarigold`, `LookSeaGlass`. Still missing: the list of saved looks when it is open, a look being renamed or put in the trash, the two fonts for code, "Your Mac's own font" in the list of fonts, a font file that can't be used, the dark side being changed while the window is light, and all of it at 960 × 640.
- [ ] **Step 3: Draw the rest with the pieces in `kit.py`.** There already: `PlanCalendar`, `PlanTable`, `FieldNew`, `PlanTimeline`, `PlanMap`, `SavedView`, `ViewNew`, `Tabs`, `MenuBarWaiting`, `QuickAdd`. Not yet: the week in the calendar, week and quarter in the timeline, own fields on an issue and in a team's settings, snooze, reactions, a piece of the map that is too big, the small window empty and done, choosing the key combination, the empty states, and calendar, timeline and map at 960 × 640. All of it in Fleece, light and dark, at 1440 × 900 and 960 × 640: table with a cell being edited and columns being chosen; calendar as month and week, with the list of issues without a date and "12 more"; timeline at three zooms, with a project open and one folded, an issue without a start and one that is late; map with the longest chain, a piece that was too big, and an issue from another team; saved view and favorites with a folder in the sidebar; own fields in a team's settings and on an issue; snooze; reactions; tabs with two pinned; the menu bar's menu; the small window empty, finding and done; choosing the key combination; each empty state.
- [ ] **Step 4:** `check_contrast()` and a look at both sizes, as in 1b.
- [ ] **Step 5 (owner):** Say yes or no to each, in the five groups above. Decide the other nine points.
- [ ] **Step 6: Commit.** `git commit -m "docs: draw the views and pages of stage 4"`

### Task 2: Try what no documentation says
**Files:** Create: `docs/notes/stage-4-trial.md`. Trial code stays in the scratch folder.
- [ ] **Step 1: Try each in a throwaway Tauri app and write down what happens:**

| Question | If it doesn't work |
|---|---|
| On a fresh Mac user: does `⇧⌥⌘N` arrive with another app in front, without the Mac asking for anything? (We found no Apple page that says. Two write-ups from 2026 report that signing up for keys works without a permission on macOS 15 and 27.2, but nobody pressed them there.) Also while a password field has the cursor | The menu bar’s "Quick Add" |
| Does RegisterEventHotKey deliver the shortcut to the application event target inside Tauri’s loop? | Keep the shortcut off and use Quick Add from the menu bar. |
| Keys that another app holds: what does the call say, and who gets them? | The "press it once" check decides, not the call |
| A window with `always_on_top`, `decorations(false)`, `visible_on_all_workspaces`: does it show over another app in full screen, with the cursor in its field? | tauri-nspanel 2.1 (MIT or Apache-2.0); else it opens on the desktop |
| After it closes, is the app from before in front again, with our main window open or hidden, with `AppHandle::hide` or without? How long from the keys to a blinking cursor, and how much memory does the hidden page hold? | Our app stays in front, and the notes say so; make the page at each use |
| A font from bytes (`new FontFace(name, bytes)`) under `font-src 'self'`; a broken one; one of 20 MB | Serve fonts at an address with a one-time name |
| React Aria's Table in a `Virtualizer` with 5,000 rows and 25 columns: the first column stays in place, widths can be changed, a field opens in a cell, VoiceOver reads it | TanStack Virtual for the rows; the first column scrolls along |
| 43 lists that can be dragged between (a month and the side list) by mouse and keyboard | A date field on `D` for the keyboard |
| dagre in a worker under `worker-src 'self'`: 100, 500 and 1,000 issues, each way of `ranker`; the same with d3-dag's "fast". React Flow with 500 boxes under `style-src 'self'`: does it look right, move smoothly and complain about nothing? | The quicker one; if both are too slow, pieces of 200. For React Flow: our own SVG with d3-zoom (ISC) |
| Does a menu bar menu that is open survive being replaced (`TrayIcon::set_menu`)? | Replace it only while it is closed |
| `⌘W`, `⌘T`, `⇧⌘T`, `⌃Tab`: menu or page? (That the app reaches the page is known: `go` in `app.rs` sends `nonlinear:go` that way.) `⌘W` is "Close window" in the Mac's menu now | All in the Mac's menu |
| Colors set with `style.setProperty` on `<html>`, 17 at once, 30 times a second, with 40 rows and a board in sight: smooth? | Only the preview changes while a slider moves, the page when it is let go |

- [ ] **Step 2: Commit.** `git commit -m "docs: record what the trial for stage 4 showed"`

**For every task that adds a call** (3 to 6 and 14). A new `Op`, `OwnerOp` or `WindowOp` also needs: its line in `CALLS` in `core/src/undo_rules.rs` (it can be taken back, or the sentence that says why not), its place in `server/src/call.rs`, its kind and its answer in the window's `store/calls.ts`, its case in `server/tests/common/window_ops.rs` and `carried.rs`, and the types made again (`cargo test -p nonlinear-wire --features types`). Tests hold most of these lists.

### Task 3: Core: start dates, snooze, and rows that know what they wait for
**In place:** `crates/core/src/migrations/0003_issue_starts.sql` adds the issue start date. `rows.rs` and `views.rs` read the first work claim. `edit.rs` and `undo.rs` check the final dates of a whole step. The wire types are in `crates/wire/src/{asked,rows,views}.rs`. Use `non edit --start DAY` or `--clear start`. Checks live in the existing edit, undo, rows and server tests.
**Implemented on yours-live.** Start dates and blockers were already present. Migration 0011 adds `until_ms` and `woke_at` to the Triage table from 0007. Triage keeps local dates and `since_event`. Timed changes use `issue.snooze_time`. `OwnerOp::Snooze(Snooze { id, until, wake, end_claim })` accepts one issue ID, an optional UTC millisecond time and the exact claim shown (`Had { crew, since }`). A missing time means until activity. Use `wake: true` to undo the snooze explicitly. `WindowOp::Snoozed` returns active IDs and times.

Only the owner’s lists hide an issue. An agent can still claim it. The owner can confirm ending an existing claim, and undo never reopens it. Housekeeping and the end of a change check for wakeups. The Inbox gets a `woke` line with the reason. See `crates/core/tests/yours.rs`.

### Task 4: Core and `non`: fields of the owner's own
**Implemented on yours-live.** Migration 0013 holds field definitions, their fixed choices and issue values with authors. See `crates/core/src/own_fields.rs` and `crates/wire/src/yours.rs`. The eight kinds include person. `OwnerOp::SaveField` creates or revises a definition. `Field::Own` edits the numbered values, including additions and removals for several choices. `TrashKind::OwnField` hides the values until restoration or emptying. Moving to another team hides inapplicable fields.

Use `non fields`, `non set TST-12 Size Large`, `non set TST-12 Size --clear`, or repeated `--field Size=Large` with create and list. `Op::Fields` lists shared fields and fields from teams the caller can see. `Op::SetField` sets one. NewIssue and ListFilter take a list of Name=Value strings. Issue briefs include field values and mark text from other agents. An agent cannot overwrite the owner’s value. The 5,000-row timing still needs a quiet Mac.

### Task 5: Core and `non`: saved views, favorites, reactions
**Implemented on yours-live.** Migration 0010 keeps the window’s versioned view and table choices together. `WindowOp::SavedViews` reads them. `OwnerOp::SaveView` checks the revision. Store agent filters by crew number and show the current names. A view in a trashed project or team releases its name until restore. Emptying a field or label removes its filters and clears affected saves. Agents use `non list --view NAME` on open issues in their teams. Lookup and suggestions include only shared views and views from those teams. Compare the window and command for more filter combinations before closing this task.

Favorites use ordered addresses and one level of folders in the owner’s settings. `OwnerOp::SetFavorites` compares the old list before replacing it. `WindowOp::Favorites` follows moved issues. Migration 0012 adds reactions. `Op::React` is for both owners and agents. `non react TST-12 👍` toggles a mark, with `--comment NUMBER` for a comment. History shows the last reaction in a burst by the same author on the same issue. Each gap can be at most 30 seconds. Reaction notices start off.

### Task 6: Core and server: looks and font files
**Files:** Create: `crates/core/src/{looks,fonts}.rs`, `crates/wire/src/looks.rs`, `NNNN_looks.sql`. Modify: `crates/core/src/{files,backup_needs,sent,trash,trash_list,emptying,prefs,undo_rules}.rs`, `crates/server/src/pages.rs`, and for Step 4 `crates/wire/src/phone.rs`, `crates/core/src/{phone_copy,phone_mail}.rs`, `web/src/phone/`. Test: `crates/core/tests/look.rs` (there is a `looks.rs` already, about something else), `crates/server/tests/pages.rs`

**Interfaces — Produces:**
```rust
pub struct Look { pub v: u32, pub theme: String, pub mode: Mode, pub rows: RowHeight, pub icons: IconSet,
  pub fonts: BTreeMap<Job, FontRef>, pub own: BTreeMap<String, Sides> }   // own: a built-in theme -> what was changed in it
pub struct Sides { pub light: Colors, pub dark: Colors }                  // Colors = BTreeMap<ColorName, String>, each "#rrggbb"
pub enum ColorName { … }                                                  // all 17 of palettes.ts. The page offers nine; the others are only there if "Fix it for me" had to move them
pub struct SavedLook { pub id: i64, pub name: String, pub look: Look }
pub enum Job { App, Head, Side, List, Docs, Button, Code }                // the seven of 1b; one that is missing follows App, Code its own
pub enum FontRef { Built(String), Own(i64) }                              // "mac" is one of the built-in names
pub struct OwnFont { pub id: i64, pub name: String, pub files: Vec<FontFile> }
pub struct FontFile { pub sha: String, pub size: u64, pub weight: (u16, u16), pub italic: bool }   // a variable font has a range
// font_files(id, font_id, sha, size, weight_from, weight_to, italic), with the index fonts_by_sha;   FileTable::Fonts
OwnerOp::{SetLook(Look), SaveLook { id: Option<i64>, name, look }, AddFont { sha, file_name }, RenameFont { id, name }}
TrashKind::{Look, Font};  Part::Looks;  Basics gets looks and fonts
```
The look that is on stays a preference: `SetLook` checks it and keeps it under the one name `look`, so every window hears of it as of any other (`Part::Prefs`). From then on `SetPref` refuses that name. What was saved under a name are rows, because a preference that is written over is gone. *If the owner wants themes of their own beside looks:* one more kind, `OwnTheme { id, name, base, sides }`, with `SaveTheme` and `TrashKind::Theme`, and `Look::theme` can name it.
- [ ] **Step 1: The reading of a font file, by itself** (it waits for nothing): `read_font(bytes: &[u8]) -> Result<ReadFont { family, weight, italic }, CoreError>` with skrifa, pure. Tests: the three TTF files in `web/fonts/` (Lexend, Nunito, JetBrains Mono) give their names and ranges; the five WOFF2 files there, a collection (`.ttc`), a text file and an empty one are refused in plain words; one cut off in the middle and 1,000 with random bytes changed are refused or read, and nothing panics.
- [ ] **Step 2: Write the failing tests:** 1b's single preferences (theme, light or dark, the app's font, row height) become a `Look` with nothing lost; a color that isn't `#rrggbb`, an unknown color or job is refused, a theme or icon set that is unknown (from a newer version) is kept and shown as the usual one; files of one family become one font; a font of 21 MB is asked about before it is kept, and kept after the press; **a font's file is in every backup and survives the clearing** (`FileTable::Fonts` names it, so `files_in_use` and `sent::needed` do, and `IS_NAMED` as well, also while the font is in the trash), and a backup from before this table can still be read; a font that a look uses can go in the trash, and the look says so and shows the usual one; when the trash is emptied, the file goes only if no attachment has the same; an agent can neither add a font nor change a look; a backup put back brings the look, the saved ones and the fonts along; the page comes with the right colors at once.
- [ ] **Step 3: Implement, run.** A font is sent as every file is (`PUT /v1/blobs`, then `AddFont` with its hash) and fetched with `GET /v1/blobs/{sha}` and the key, so the door gets no new address. The server writes `data-theme`, `data-font` and `data-icons` into the page (1b's Task 8 does the first two) and hands out `/assets/look.css`, made from the look: a block for own colors, so that no wrong ones flash up. It is a file, because the page's policy refuses styles inside of the page. In it stand only names from our own list and values that are `#` and six hexadecimal digits. The history has one event for each pause of half a second, not for each step of a slider, and it says what changed.
- [ ] **Step 4: The phone's part of this stage,** once stage 2 is in (its plan leaves it to this one): the look is in `Whole` and `Step`; a font file up to 6 MB is fetched with `Want`, as a picture is, and kept there; for a bigger one the phone takes a built-in font and says so; `PhoneOp::Snooze`, and what is snoozed is out of sight there too. Tests: `the_look_comes_along_and_a_font_over_6_mb_doesnt`, `an_issue_is_snoozed_from_the_phone`, `a_snooze_whose_time_is_over_when_the_mac_gets_it_changes_nothing`.
- [ ] **Step 5: Commit.** `git commit -m "core, server: keep looks and the owner's fonts"`

**As it was built (2026-12-30).** Steps 1 to 3 and 5 are done, Step 4 (the phone) isn't. Different from above:
- `Look` has two more fields. `on` is the saved look that was put on last. `paint` has the colors of the theme that is on as the window worked them out: the server writes them into `/assets/look.css` and never works any out, so `derive.ts` has no second copy in Rust.
- `set_look` leaves an event `look.wear` with the whole look on both sides, so Undo, ⌘Z and the history have it as they have everything else. `set_pref` still can't be taken back.
- Saved looks and own fonts aren't in `Basics`. `WindowOp::Looks` answers both, and `Part::Looks` says that they changed.
- `SaveLook` only makes a new one. Another name is `RenameLook { id, name }`.
- The question about a font above 20 MB is asked by the page before the file is sent. The core takes any size that a file may have.
- `0006_looks.sql` adds `looks`, `fonts` and `font_files`. It rebuilds the `trashings` index for every kind of event that `trash_list.rs` looks up. `FONTS_SINCE` in `files.rs` is 6.
- skrifa is 0.49.0, because the sandbox of the build let nothing newer in. Nothing that we call has to change for 0.50.

### Task 7a: Web: one list of rules, and more themes
**Files:** Create: `web/src/theme/{rules,blocks}.ts`. Modify: `web/src/theme/{themes.test.ts,palettes.ts,themes.css}`, and for each new theme `THEMES` in `crates/server/src/look.rs` and `docs/mockups/kit.py`.
**Interfaces — Produces:**
```ts
type Colors = Record<Color, string>                                 // all 17, in palettes.ts
type Rule = { what: string, needs: 4.5 | 3, text: Color, on: Color, share?: number, onShare?: number, over?: Color }
// share: only this much of `text` over the color `over`. onShare: only this much of `on` over it
const rules: readonly Rule[]
const under: (colors: Colors) => { rule: Rule, has: number }[]      // never rounded
const blocksIn: (sheet: string) => Map<string, Colors>              // the blocks of themes.css by their names, "fleece-light"
```
What `themes.test.ts` asks for today, moved and not changed: 42 rules at 4.5, 24 at 3, and the four with mixed colors. The strength of the grip is read from `icons.css` in the test, so the test holds that `rules.ts` has the same number. **`onShare` is new here (2026-12-28):** in three of five kinds of mixed rules the ground is what is mixed (a bar on its own track, words on a bar, the edge of a bar), and `share` can only say it of the text. Turned around, a rule would name the ground as the text, and `fix` goes by `text` when it looks for what to move.
- [x] **Step 1:** The test goes by `rules.ts`, and says exactly what it said before: change one color in each of the eight blocks by hand, and the same names come out as before the move.
- [x] **Step 2: Rules for what this stage draws:** words on a bar that is 16% of a mark's color over the page, and the mark in front of them (calendar), and the edge of a bar whose inside is 12% of the same color (timeline), at 3 to 1. They are drawn in `yours.py`. Which colors a bar can have is `pickedColors` in `icons/marks.tsx`: seven, with `acc` and `mut` and without `ask`. The test holds that `rules.ts` has the same seven.
- [x] **Step 3: Marigold and Sea Glass.** The owner has said yes to these two, and to no more. Two blocks each in `themes.css`, one line in `palettes.ts`, one name in `look.rs`, from `MORE` in `docs/mockups/yours.py` (its color `merg` is `--check` here). The tests for all themes and the gallery take them up by themselves: 7 browser tests more for each side, in `look.spec.ts`, `issues.spec.ts` and `shared.spec.ts`.
- [x] **Step 4: Commit.** `git commit -m "web: one list of what has to be readable, and two more themes"`

### Task 7b: Web: own colors that can be read
**Files:** Create: `web/src/theme/{derive,fix}.ts`. Modify: `web/package.json` (colorjs.io `0.7.1`). Test: `web/src/theme/{derive,fix}.test.ts`
**Interfaces — Produces:** `type Own = Partial<Colors>` (what was changed on one side, the `Colors` of Task 6); `derive(base: Colors, own: Own): Colors` (all 17); `otherSide(base: Colors, own: Own): Own` (a dark side from a light one, or the other way round); `fix(base: Colors, own: Own): { own: Own, moved: Color[], surfaces: boolean }`; `changed(own: Own, color: Color, to: string): Own` (somebody picks a color: what was worked out from the old one goes away, see below); `isDark(page: string): boolean`. Pure functions. `base` is the block of a built-in theme for the side that comes out. So `otherSide` gets the block of the *other* side: the hues come from `own`, and how light each color is from there. The blocks are read with `blocksIn` of Task 7a, so that no color stands in two places. In the page the sheet comes from `import sheet from './themes.css?raw'` (Task 8b); a test holds that this gives the same as the file.

**The colors that nobody chooses are worked out** by the rules of `vals()` in `more.py`, but only those that hang on a changed one, so that a small change of the accent doesn't move the cards:

| Worked out | From | How |
|---|---|---|
| `card` | `panel` | toward white, 60% on a light page, 6% on a dark one |
| `well`, `line` | `panel`, `ink` | 3.5% and 15% of the text over the page |
| `sel` | `side`, `ink` | 10% of the text over the sidebar |
| `mut` | `ink`, `panel` | 26% of the page over the text |
| `soft` | `panel`, `acc` | 13% of the accent over the page |
| `onacc` | `acc` | `#000000` or `#ffffff`, whichever reads better (`wordsOn` in `derive.ts`). The drawing's `#14181c` leaves an accent such as `#7a7a7a` with no readable text |
| `ask` | `acc` | the same |

`fix` may also have to move one that is worked out (`mut`, `card`, `well`). Then it stands in `own` beside the nine and wins over the table. As soon as somebody changes a color that it hangs on, it goes away again, or old cards would stay behind on a new page. `changed` does that, so the page sets a color with it and never by hand.

Light or dark goes by the page's own lightness, not by the name of the side: `color-scheme` follows it, or a white page on the "dark" side gets dark scroll bars. `isDark` says it: dark is a page on which white reads better than black, so a luminance below 0.179. (The drawing has 0.2.)

**How `fix` works,** because it isn't obvious:
1. Work out all 17 colors, and list the rules that aren't kept, measured on the rounded `#rrggbb`. If there are none, nothing changes.
2. For each *text* or *mark* in the list, and no other: keep its hue, and take the lightness nearest to the present one, up or down in steps of 0.005 in OKLCH, at which all its rules are kept. Lower its strength (chroma) only as far as the screen's colors need. Two things go along: `ask` with `acc`, if they were one color (then both move as soon as one of them can't be read), and the words on a button, which turn black or white if they have to.
3. If one finds none, the surfaces lie too far apart, or the page is too near the middle between black and white. Move `--side` one tenth of the way toward `--panel`, work the derived surfaces out from that, a tenth weaker, and do 2 again **from the colors of the beginning**, then two tenths, and so on up to nine. Not ten: with the same color everywhere nobody sees where a card ends.
4. If nine tenths aren't enough, `--panel` itself moves by 0.01 in lightness, away from the middle, and 3 begins again, with the fewest steps of both kinds together.
5. If `ink` or `acc` has moved, work out anew what hangs on them, and do 2 to 4 again beside that, until they stay (six times at most). From the second time on no background moves only for that: rather a derived one stays as it is, almost the color that would come out. **A derived surface never keeps the color that it got from a text nobody could read.** A chosen row on a dark page with dark text is the page itself, and no rule notices that: the rules only ask whether words on it can be read.
6. Say in `own` only what is different from what `derive` gives by itself. `--line` never is, unless somebody chose it: no rule asks anything of it, so it is always worked out. `surfaces` says whether 3 or 4 *had* to move a background. One that only followed the text or the accent stands in `moved`, but doesn't count.

*What is known about it (2026-12-28, with the 91 rules of 7a):* the way of this plan's first version was tried first, word for word: mend, then all backgrounds a tenth, then mend again from where it stands, and from the sixth round on the page too. It still works: all of 2,000 random sets and all 256 grays as page, light and dark, came out readable. But it took up to 21 rounds, and for one set in twenty about half a second or longer, 1.4 seconds at most. And it never goes back: what an early round has moved stays moved, and from the sixth round on the page moves whether that helps or not. In 400 sets it moved the page 127 times, the way above 62 times. So the way was changed. With it 20,000 random sets came out readable, and fixing them twice changed nothing. In WebKit one fix takes 2 milliseconds mostly, and 17 for the hardest of 1,000.

*Three things to know.* A gray page between about `#606060` and `#888888` can't stay as it is: quiet bars in charts and words on a bar find no color there. It moves by at most 0.1. A white page beside a black sidebar gets a gray sidebar (`#808080`), because `ink` is the text on both. Everything can be read there, but the marks get so dark that red, green and violet look almost alike: the backgrounds move only as far as it takes for some answer to exist. If somebody minds that on the page of Task 8c, let them move a few tenths further. And 44 of 11,380 colors that were chosen by hand and could be read moved all the same, by a little (0.034 in lightness at most): what lies behind them had followed another color and got a little stronger, such as the bar of a mark or the quiet ground of the accent.
- [x] **Step 1: Write the failing tests:**
```ts
"the built-in palettes keep every rule, and fix changes nothing in them"
"any colors at all come out readable"                      // 2,000 random sets: all 9 colors, some of them, all 17. under(...) is empty; one fix takes under 50 ms of work for the processor
"a readable color that was chosen by hand moves only if nobody could read it any more"   // it stays exactly as it was, but for about 4 in 1,000: a text on the bar of a mark that got darker, for example
"a fixed color keeps its hue"                              // within 3 degrees, if enough color is left to have one: 40 of 255 between its strongest and its weakest part
"a white page beside a black sidebar"  "every gray as page"  "text in the color of the page"   // `surfaces` says whether a background moved
"it says that a background had to move only if one had to"  // also where text and grounds would follow each other to and fro
"one accent stays one color, also if it can’t be read in one of its two places only"   // with an own `--well`: "waiting on you" is words there and needs 4.5, the accent only a mark
"4.499 is not enough"                                      // never rounded
"fixing twice is fixing once"
"what is worked out follows the text and the accent"       // dark on dark, light on light, both the same: lines, the chosen row and quiet grounds can still be seen
"light and dark never touch each other"
"a changed accent moves only what hangs on it"
"the other side has the same colors, and is readable"      // 500 random light sides and 500 dark ones: each hue within 3 degrees, under(...) empty
```
- [x] **Step 2: Implement, run, commit.** `git commit -m "web: check that own colors can be read, and mend them"`

### Task 8a: Web: three icon sets
**Files:** Create: `web/src/icons/ink.tsx`, `web/src/gallery/icon-sets.tsx`. Modify: `web/src/icons/{icons.ts,icon.tsx,marks.tsx,portraits.tsx,marks.test.tsx}`, `web/src/gallery/`. Test: `web/src/icons/{ink,pencil}.test.tsx`, `web/tests/icons.spec.ts`
**Interfaces — Produces:** `type IconSet = 'pencil' | 'stamp' | 'yarn'`; `<IconsProvider set={…}>` (without one it is Pencil), so that three sidebars with three sets can stand beside each other, as `LookIcons` shows. `<Icon name size color label>` and `IconName` stay as they are.
- [ ] **Step 1: Take the layers apart again.** Each entry in `icons.ts` becomes `{ body?, det?, line? }`, each a list of shapes, from the dictionary `I` in `kit.py`. `play` isn't there: it is one closed shape, filled in every set. New ones from `yours.py`: `star`, `pin`, `timeline`, `map`, `number`, `several`. So there are 62. **One line of text instead of the layers is allowed too:** that is how an icon looks on a branch from before this task. Until somebody takes it apart, Stamp draws all of it as open lines, and a test names it. **Three lost their shape in Stamp, so the drawing was mended with the owner's yes (2026-12-28):** `clip` and `nobody` say in `inStamp` what their lines have of their own, and the pointer of `mock` lies in a layer `over` the body, with a gap in `--ko` around it.
- [ ] **Step 2: Write the failing tests:** Pencil draws letter for letter what it drew before, for all 56; every icon draws something in every set; Stamp fills the body, cuts its marks out in `--ko` and has thicker lines; Yarn has the wide faint line and the dashed one over it, and nothing filled but `play`; `heavy` ones have their own widths in each set (the numbers are in `symbol()` in `kit.py`); an unknown set is Pencil; VoiceOver hears the same in all three; the statuses, priorities and portraits are the same in every set. Three statuses (Triage, Canceled, Duplicate) and the portrait of the owner in another window are drawn with an icon, so those have to say that they stay with Pencil. The flags but "Stuck" are icons and go with the set, as `flagmark` in `kit.py` has them.
- [ ] **Step 3: Implement.** In the gallery all icons in all three sets at 16, 18 and 24 pixels, on every ground that a part has (`--panel`, `--side`, `--card`, `--well`, `--sel`, `--soft`, `--acc`, `--stuck`), light and dark, in one picture that a person looks at. **Commit.** `git commit -m "web: add the icon sets Stamp and Yarn"`

### Task 8b: Web: wearing a look
**Files:** Create: `web/src/theme/own-fonts.ts`. Modify: `web/src/theme/{look,fonts}.ts`, `web/src/App.tsx`, `web/src/screens/issues/issues.css`, the sidebar's style sheet, `web/tests/gallery.ts`, `web/src/gallery/gallery.tsx`. Test: `web/src/theme/look.test.ts`, `web/tests/look.spec.ts`
**Interfaces — Consumes:** `Look` of Task 6. **Produces:** `worn(look, mac: { isDark, moreContrast }, fonts: OwnFont[]): { theme, side, colors: Partial<Colors>, scheme, fonts: Record<Job, string>, icons }`, pure; `useLook(look)` puts it on `<html>`; `<Wearing look side>` puts another one on a part of the page (previews); `codeFonts` beside `fonts`; `stackOf(font)`.
- [ ] **Step 1: Write the failing tests:** each of the seven jobs gets its font and nothing else changes, *measured on real screens* (`--font-list` in the list and on the board, `--font-side` in the sidebar); own colors and back; a theme or a font that is gone gives the usual one; a font from bytes, in several weights, is called `own-12` inside and never by its own name (one that calls itself "Inter" doesn't push ours out); a file that breaks while loading leaves the text in the app's font; "Increase contrast" still makes the lines as strong as quiet text (own colors on `<html>` win over the rule in `themes.css`, so `line` is left out then); a part of the page with another look has its text color and its font too, not only its ground.
- [ ] **Step 2: Every check of 1b with own looks.** `openGallery` takes a whole look. `look.spec.ts` goes over the gallery with four more: random colors after `fix`, the ugliest set of 7b after `fix`, Stamp, and Yarn with a different font for each job. That is axe for contrast, the ring at each stop of Tab, and words that are cut off.
- [ ] **Step 3: Implement, commit.** `git commit -m "web: wear own colors, a font for each part, and an icon set"`

**As it was built (2026-12-30).** Most of what this asks for was in `appearance/wear.ts` already. `ChosenLook` in `appearance/chosen.tsx` puts it around the window, and `useTryOn` is how the page has the window wear what isn't saved yet.

### Task 8c: Web: the Appearance page
**Files:** Create: `web/src/screens/appearance/`. Modify: `web/src/screens/preferences/look.tsx` (its page becomes this one), `crates/app/src/{menu,app}.rs`. Test: `web/tests/appearance.spec.ts`
Three pages under "Appearance", as drawn: Theme and colors; Fonts; Icons and rows. At the right of the head, the saved looks and "Save this look…". In a small window the button is inside the list of saved looks. The saved ones stay under **You > Appearance** once Preferences switches to its grouped left list (see [One page, several plans](2026-12-28-one-page-several-plans.md)). The saved ones also stand among the themes, with a star.
- [ ] **Step 1: Write the failing tests:** each of the 9 colors is changed by mouse, by keyboard and by typing `#rrggbb`, and shows at once in this window and within a second in another; the note says which color is hard to read and on what; "Keep them" keeps them, and the note stays small; "Fix it for me" shows what it changed, and one "Undo" gives back what was there; another theme and back keeps the own colors; "Back to the theme" is one step that can be undone; a look that is saved with one side colored has the other side too, and it can be read; changing the dark side while the Mac is light shows a dark preview; a look is saved, chosen, renamed and put in the trash; each of the seven jobs gets its font; "One font everywhere"; a font is added by choosing and by dropping, in several weights; with the worst look of Task 7b the note and its buttons can still be read; "Use the built-in look" in the Mac's menu works while the page is unreadable; the widest own font passes 1b's measuring of cut-off text on this page, or the page says which part will cut off.
- [ ] **Step 2: Implement** as drawn. The page wears a change at once and sends it when the hand has rested for half a second (`onChangeEnd` of the slider, or a pause in typing). If the server stops responding during a color change, keep the change even if you leave the page. When the server returns, apply just those colors to the latest look for their theme. "Use the built-in look" is an entry in the Mac's menu that goes to an address of this page (`nonlinear:go`). It keeps the look from before, and "Undo" brings it back.
- [ ] **Step 3: Commit.** `git commit -m "web: add the Appearance page"`

**For Tasks 9 to 16.** The rule of 1b's Tasks 9 to 18b holds: a drawing with a yes; its Playwright file and the helper checks passing, once with a random own look (Task 8b, Step 2); used by hand in the real app, by mouse and by keyboard alone, with a picture; its row in `docs/linear-parity.md` set to done; a commit named `web: add <the screen>`.

### Task 9: Saved views, favorites, own fields, snooze and reactions in the window
**Window on yours-live.** See `web/src/screens/yours/`, the existing issue and table editors, team settings and `web/tests/real.spec.ts`. Saved views open at `/view/:view`, in the sidebar and from the command menu. Team fields use the fields tab in team settings. The five articles are in `web/guide/articles/`. Check the live controls, keyboard focus, drafts and scrolling in WebKit.

### Task 10: Table

Team and project issues use `web/src/screens/issues/screen.tsx`. Each of the four screens below has a `live.tsx` beside it. The choice of layout stays in `view.<place>` and the address. Filter and search carry across layouts. `web/tests/real.spec.ts` follows the same issues through all four. Custom fields depend on Task 4.
**Files:** `web/src/screens/table/`. Test: `web/tests/table.spec.ts`
- **Checks in the gallery and on the live page:** 5,000 issues and 25 columns open within a second and scroll with no frame over 32 ms, never with more than 80 rows in the page; every column that can be changed is changed in its cell (`Enter` opens, `Enter` saves and goes down, `Tab` saves and goes right, `Esc` gives up); a cell that an agent changed meanwhile shows both values; changing a cell of 20 chosen rows changes all, after asking, and one undo takes it back; columns are shown, hidden, moved and made wider, also by keyboard, and stay so in the view; a click on a heading sorts by it, own fields too; groups fold; the row in use stays in sight when another one moves.
- [x] **Implementation** with React Aria's `Table`, `TableLayout` and the pickers of the issue page. What a cell may do comes from one list, `columns.ts`, so that stage 3 adds "Checks" with one entry.

### Task 11: Calendar
**Files:** `web/src/screens/calendar/`. Test: `by-day.test.ts`, `web/tests/calendar.spec.ts`
**Interfaces — Consumes:** `Group` of `arrange.ts`, the calculating with days in `parts/days.ts`, the region that the app says once (`I18nProvider`). **Produces:** `byDay(groups: readonly Group[], from: string, days: number, most = Infinity): OneDay[]`, pure; an issue stands on the day it is due.
- **Checks in the gallery and on the live page:** months with 4, 5 and 6 weeks; weeks begin as the Mac's region says, or as chosen; the change to summer time loses no day; with 5,000 issues another month shows within 100 ms; dragging to a day sets the due date, and to the side list takes it away; an issue without a date is dragged in from the side list, which can be searched; 12 chosen issues move together by the same number of days; a day before the issue's start asks whether to move the start too; `D` does the same without dragging; late ones stand at the top of the side list; "12 more" opens the whole day; projects' dates show as a thin line; an issue that an agent finishes while it is dragged is named, and nothing moves.
- [x] **Implementation** with `GridList` for each day, the dragging of 1b's board and `@internationalized/date`. Month and week. The words on a project's bar keep the rule of Task 7a, Step 2.

### Task 12: Timeline
**Files:** `web/src/screens/timeline/`. Test: `bars.test.ts`, `web/tests/timeline.spec.ts`
**Interfaces — Produces:** `bars(groups: Group[], projects: ProjectView[], today): Bar[]`, pure. An issue's bar begins at `starts_on`, else on the day of `began_at` (drawn soft, "began"), and ends at `due_on`, or when it was finished. Without a begin there is only a mark on the due date. Without either it is counted under its project: "9 without dates".
- **Checks in the gallery and on the live page:** each of the six cases of begin and end; week, month and quarter with 32, 10 and 4 pixels a day, and the day in the middle stays there on a change; 5,000 issues open within a second and scroll with no frame over 32 ms; dragging a bar moves both dates in one change, dragging an end moves one; `⌥←` and `⌥→` move by a day, with `⇧` the end (other keys on Windows: stage 15, "Keys"); VoiceOver hears "14 to 18 January"; an end can't pass the begin; a project's bar moves only the project, and says how many of its issues now lie outside; projects fold and stay folded; today has a line; late has a word, not only a color.
- [x] **Implementation** in the same virtual list as the list view, with React Aria's `useMove` for the bars. A bar's color is one of the names in `palettes.ts`, never a number, and keeps the rule of Task 7a, Step 2. What waits for what is on the map, not here.

### Task 13: Map of what waits for what
**Files:** `web/src/screens/map/`, `web/src/screens/map/places.worker.ts`. Test: `chain.test.ts`, `pieces.test.ts`, `web/tests/map.spec.ts`
**Interfaces — Produces:** `pieces(shown): LinkedRow[][]` (what hangs together); `chain(all, shown, measure: "steps" | "days"): Chain`, both pure. `shown` is what `arrange` let through. The longest chain is looked for among *all* unfinished issues that hang together with a shown one, because a chain with a hole would lie; those that the filter hides are small, faint boxes with "Not in this view". In days, an issue counts from start to due, both included, and one without both dates counts as 1 and is named. Of two chains of the same length, the one with the more urgent first issue, then the lower number.
- **Checks in the gallery and on the live page:** the longest chain of 5,000 issues with 3,000 links is found in under 50 ms, and is the same as a slow, simple search finds on 500 random small maps; a finished issue breaks no chain and is in none; a chain goes across teams, and through issues that the filter hides; a circle that came from elsewhere is shown as one, and nothing hangs (the core refuses circles, imported data might have some); 1,000 linked issues among 5,000 are on the screen within a second, and the window never stands still for 50 ms; a piece of more than 500 shows the longest chain and two steps around it, and more on request; a line drawn from one issue to another makes it wait, and a circle is refused with the core's words; a line is chosen and taken away, and one undo brings it back; every issue can be reached and opened by keyboard, along the lines.
- [x] **Implementation.** `nodesDraggable: false`, `deleteKeyCode: null`; an empty map explains how an issue comes to wait for another. The chain has a thicker line and the words "Longest chain, 7 steps". The credit stays, and its link leaves through `Desk`.

### Task 14: Tabs

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 23, Step 3, adds "Open links in a new tab" and "Go to the tab that has it".*

**Files:** Create: `web/src/screens/tabs/`, `crates/server/src/tabs.rs`. Modify: `remains.rs`, `web/src/screens/shell/`, `keys.ts`, `crates/app/src/menu.rs`. Test: `web/tests/tabs.spec.ts`
**Interfaces — Produces:** `Tab { id, entries: string[], at: number, pinned: boolean }`, one router with a memory history for each (React Router's `MemoryRouter`, reactrouter.com). `WindowOp::{KeepTabs, Tabs, CloseWindow}`. They are kept in `tabs.json` in the data folder, not in the database: opening a page isn't history. A broken file means one tab with the board.
- [ ] **Step 1: Write the failing tests:** `⌘T`, `⌘W`, `⇧⌘T`, `⌃Tab`, `⌘1` to `⌘9`, and `⌘`-click; back and forward stay inside a tab; `⇧⌘T` brings back the last 20, each with its way back; the last tab closes the window, not the app; a pinned tab stays at the left, isn't closed by `⌘W`, and opens other pages in a new tab; tabs can be moved, also by keyboard; they are there again after quitting and after a crash; a tab whose issue is in the trash says so; two windows keep their own; a copy that can only be looked at writes no `tabs.json`; 30 tabs need no more memory than one plus 20 MB, because only the one in front is built.
- [ ] **Step 2: Implement.** "Close window" with `⌘W` in `menu.rs` is the Mac's own entry now and becomes one of ours. So `⌘T` and `⌘W` leave the list `taken` in `keys.ts`. On Windows the same keys with `Ctrl` come from the app's menu, too (stage 15, Task 7). The menu tells the page with one of the fixed words, in the way of `nonlinear:go` in `app.rs`. Linear's changelog of 2026-06-18 describes pins and separate histories. We found no page about reopening a closed tab; ours works as in browsers.

### Task 14b: Tabs and pins for everything *(asked for on 2026-12-31, belongs to Task 14 and goes before it)*

Use "Pin to sidebar" and "Unpin from sidebar" in the issue and project menus, the button at the top, and their accessible names. Keep ⌥F. Check the same labels in `web/tests/favorites.spec.ts` and `real-projects.spec.ts`. The sidebar section says "Pinned".

*The owner: "make everything able to be opened in a new tab" and "anything can be pinned in the sidebar", by a right-click and by buttons in sight, "so you could have a wiki page open in one tab and chats in the other".*

1. **Everything that has an address can be a tab:** a page in Docs, a conversation, a room, a canvas, an issue, a project, a saved view, a settings page. The row is always there, with "+" at its end, also when only one tab is open.
2. **One row for the whole window.** Chats has had a row of its own for open conversations. Two rows of tabs above each other would be the same thing twice, so an open conversation stands in the window's row like any page. Its tab has the agent's face, and a dot when it waits for you.
3. **As many tabs on the screen at once as fit,** whatever they are: a conversation, a page of the wiki, an issue and a canvas. *(The owner, on seeing the drawings: "everything that's tabbed can be optionally dragged into a window in the main screen, and then every tab that's on the screen can also be resized … and rearranged".)* It is what Chats does today with conversations, so its part (`web/src/screens/chats/{layout.ts,places.tsx}`) is made general and moves to `web/src/parts/panes/`. Nothing is built a second time.
   - **Drag a tab onto the page.** The side where it would land lights up and says so in words: left, right, above, below, or in place of what is there. Drag it back into the row, and it is only a tab again. "Open beside" and the keys do the same.
   - **The lines between them move,** by mouse and by keys. A double-click on a line makes both sides equal. A double-click on a head lets that one fill the window, and again brings the others back.
   - **One of them has the keys.** It has a quiet frame, and `⌘W`, `⌘F` and all other shortcuts are for that one.
   - **None gets smaller than 320 by 300 pixels.** What no longer fits goes back into the row, and returns when the window is bigger. The panel at the right of a conversation folds first.
   - **"Save this layout…"** keeps an arrangement under a name ("Morning": the orchestrator, the plan, my wiki page). It can be pinned to the sidebar like anything else.
   - **A second screen:** "Open in a window of its own" makes a real window of the Mac.
   - **What it doesn't do.** A link opens where it was pressed and never splits the page by itself. No agent opens, moves or closes anything there; it can only offer a link. The list of settings isn't split: a page of settings is one tab.
4. **"Pin to sidebar"** is what the star did as "Add to favorites". It is one thing with one name: the button at the head of each screen, menus outside the sidebar, and the section "Pinned" in the sidebar with its folders. What was a favorite is there as before.
5. **Three ways to each, all with the same words.** *A right-click* outside the sidebar on any row or card, any link to something inside, and on the head of a screen: "Open in new tab", "Open beside", "Pin to sidebar", "Copy link". *A button* at the head of each screen: the pin, and beside it a small menu with the other three. *The keys:* `⌘`-click and a click with the middle button open a new tab. A row shows its "…" on hover and when the keys are on it, and always where there is no hover, as rows of issues do today. It has the same menu, so nobody has to know about the right-click.
6. **Nobody is asked to understand two kinds of pin.** A tab's own menu says "Keep at the left".

Tests on top of Task 14's: `everything_with_an_address_opens_in_a_tab` (walks `addresses.txt`), `there_is_one_row_of_tabs`, `a_conversation_beside_a_page_keeps_both_drafts`, `chats_keep_the_layouts_they_have`, `what_doesnt_fit_is_a_tab_and_comes_back`, `everything_a_drag_does_the_keys_do_too`, `the_keys_are_for_the_one_with_the_frame`, `a_saved_layout_opens_with_what_is_still_there`, `a_favorite_from_before_is_pinned`, `each_menu_has_the_same_four_lines`.

### Task 14c: A sidebar of your own *(asked for on 2026-12-31, after Task 14b)*

*The owner: "so that the sidebar can be customized, and you can name and move around the different sections", with wiki pages and other screens pinned there, "PLEASE push back on anything that's a bad idea".*

**What is there already:** the star at the head of a screen puts it into "Favorites", with folders that have a name, can be moved by mouse and keys, and fold. What can't be changed yet are the lines and sections that Nonlinear puts there by itself.

**The sidebar has three parts.**

| | What stands there | What you can do |
|---|---|---|
| **Places** | Waiting on you, Inbox, My issues, Chats, Docs and the others | Put them in your own order, hide them, or drag them into a section |
| **Sections** | Yours, with your names: "Every morning", "Wool shop". And "Projects", which fills itself | Name, move, fold and remove them. Anything with an address goes in: a wiki page, a conversation, a room, a canvas, an issue, a project, a saved view, a place |
| **The foot** | Usage and stats, Crew and accounts, Trash, Preferences | It stays |

1. **A folder of favorites becomes a section.** They are the same thing, so there is one of them. What was pinned without a folder stands in the section "Pinned". Nothing has to be sorted again.
2. **Each thing stands in the sidebar once.** Dragging Docs into a section moves it there. A pinned project leaves the list under "Projects"; the page Projects still has all of them.
3. **Sections hold things and never other sections.** Two levels are quick to read. Docs has its own tree for more.
4. **"Waiting on you" can be moved but not hidden,** because agents stop there until they get an answer. The same for the foot: it is the way back when everything else is hidden.
5. **No page of settings for it.** Each line and each section has a "…" button, in sight on hover and when the keys are on it. It opens the same menu as a right-click and `⇧F10`, so nothing needs a drag: "Move up", "Move down", "Move to section", "Hide from sidebar", and at a section "Rename", "New section" and "Remove section". Removing one puts the places in it back under Places, where they were, and only unpins the rest. "Hidden places" in the same menu brings them back, each by itself, and "Reset sidebar" brings back the order from the first day and keeps your sections.
6. **Tabs and pins stay two things.** A tab is what you are working on now. A pin is where you come back every day. Neither makes the other by itself.
7. **It is yours alone.** No agent and no import changes it. When there are other people, each has their own. The phone keeps its own bar at the foot.

Tests: `a_folder_of_favorites_is_a_section_with_the_same_things`, `each_thing_stands_once`, `waiting_on_you_cant_be_hidden`, `everything_a_drag_does_a_menu_does_too`, `reset_keeps_the_sections`, `a_removed_section_gives_the_places_back`, `a_new_part_of_nonlinear_shows_up_even_in_an_order_of_ones_own`.

### Task 14d: A right-click on everything *(asked for on 2026-12-31, begins with Task 14b)*

*The owner: "anything that can be interacted with can be right clicked on to pull up a menu of things you can do", on a tab, and in the wiki "a dropdown menu of formatting options".*

**What is there already.** A right-click works on issues (list, board, table, search) and on projects. About forty other places have a "…" button with a menu and no right-click. In the wiki, marking text brings up the bar with Bold, Italic, headings and links, `/` puts something in, and the grip beside a block has a menu. A right-click there brings up the Mac's own menu for text.

**The rule: one list of actions for each kind of thing, and four ways to it.** The list is written once, in `web/src/parts/actions/`. The right-click, the "…" button, `⇧F10` and `⌘K` with that thing chosen show the same lines with the same words. On the phone it is a long press. So nothing can be found only by a right-click, and no menu falls behind another.

**The order is always the same:** 1. where to: *Open in new tab*, *Open beside*, *Pin to sidebar*, *Copy link*. (In the sidebar itself the third is left out: what stands there can be hidden or moved.) 2. What this kind of thing can do, the most used first. 3. *Move to Trash* or the like, alone at the end. At most about ten lines; more goes into a line that opens ("Status", "Priority", "Move to").

| A right-click on | Shows, after the first four |
|---|---|
| A tab | Keep at the left, Open in a window of its own, Close, Close the others, Bring back the last one |
| A line or section of the sidebar | As in Task 14c |
| An issue | As today: status, priority, who has it, due date, snooze, duplicate, brief |
| A page in the tree of Docs, a folder | New page inside, Rename, Move to, Agents on this page, Versions |
| A conversation, a room | Rename, Mark as read, Find in it, Share |
| A message | Quote, Copy text, Make an issue from it, Save as a decision |
| An agent | Write to it, Give it an issue, Pause new work, Its rules |
| A file or picture | Open, Save as, Show in Finder, Put on a canvas |
| Something on the canvas | Write a note on it, Duplicate, In front, Behind, Lock |
| A changed line of code | Write a note, Quote in the chat, Copy the place, Open in the editor |
| Marked text that nobody is writing in | Copy, Quote, Make an issue from it, Ask an agent about it |
| The empty part of a board column, a calendar day, a canvas | New issue here, or Add |

**Where our menu doesn't come: in text that somebody is writing.** The Mac's own menu has what people need there and what a page can't do as well: corrections of spelling, Look Up, Paste. In the wiki it stays, and "Format" is added to it, if the Mac's web view lets us (`willOpenMenu` of its view; tried first, in a small app of its own). If it doesn't, formatting stays in the bar above marked text, and we say so instead of taking the corrections away. In a browser and on the phone it is that bar anyway.

**On an empty place with nothing to do, nothing opens.** The web view's own "Reload" and "Back" don't belong in an app.

**Several things chosen:** the menu is for all of them and says how many. A right-click on something that isn't chosen is only for that.

**Order of the work.** 1. The part, with issues and projects moved onto it, and nothing changes for them. 2. Tabs and the sidebar, with Tasks 14b and 14c. 3. The places that have a "…" button, one screen after the other. 4. What has no menu yet: messages, marked text, lines of code, empty places. 5. "Format" in the Mac's own menu, if the trial says yes.

Tests: `every_kind_has_one_list` (a new kind of thing without one fails), `the_button_and_the_right_click_show_the_same`, `the_way_with_keys_opens_it_at_the_line`, `writing_keeps_the_macs_own_menu`, `an_empty_place_shows_no_reload`, `a_right_click_beside_the_chosen_ones_means_only_that_one`.

### Task 14e: Keep something in view *(asked for on 2027-01-01, after Task 14b)*

*The owner: "choose to have either your entire chat window or just a single chat as a pop-out window, so that your chats can be visible no matter what part of the app you're looking at", the same "for other parts of the app", and "merge it back into the main window whenever you want to".*

**What is there already:** a single chat opens in a small window of its own and goes back from there. Every tab has "Open in new window", which makes a second big window with its own sidebar. Several tabs stand beside each other. What is missing: a small window for everything else, one that stays in front, and a part of the main window that stays while the rest changes. Today a press in the sidebar opens in whichever part was used last, so it can take the place of the chat.

**Two ways, and the first needs no second window.**

| | What it does | Good for |
|---|---|---|
| **Keep in view** | The tab stays at the side of the main window. Whatever is pressed in the sidebar, in `⌘K` or in the row of tabs opens beside it | One screen, and a laptop |
| **Pop out** | The tab leaves the row and becomes a small window without a sidebar | A second screen, or beside other apps |

1. **Both are in the same places:** the menu of a tab, the menu at the head of a screen, a right-click, and `⌘K`. A tab can also be dragged out of the window. Chats as a whole can do it, with its list of conversations, and so can one conversation, a room, an issue, a page, a canvas, a view, "Waiting on you" and an agent's Browser.
2. **One thing is in one place.** Popping out moves the tab and doesn't copy it. Words that are being written, the place on the page and Back come along. If it is opened again in the main window, the small window comes to the front, as it is with chats today.
3. **"Move back to main window"** stands at the head of the small window. The tab returns to its old place in the row. Closing the small window closes the tab. Words that weren't sent or saved are kept as a draft, as they are with every tab, so nothing asks first, and "Reopen closed tab" brings both back.
4. **"Stay in front of"** has three choices in the small window's menu: **Nonlinear** (first setting), **All apps**, **Nothing**. With the first one it stays over Nonlinear's other windows and gets out of the way in other apps. It counts for this window, and the next one begins with the last choice.
5. **Small windows leave out what doesn't fit.** From 560 pixels of height Chats shows its list above the conversation (`PopOutChats`). Lower than that it shows one of them, with a button between the two. Under 420 pixels a conversation is its last messages and the text field. A board becomes a list. Nothing is smaller than 320 by 240.
6. **Everything comes back after quitting:** the tab that is kept in view at its side and in its width, the panes beside each other as they were (Task 14b left that out, only named layouts came back), and the small windows where they were, if that screen is still there. Otherwise they come back on the main one. A window always comes back whole inside the visible part of its screen, also when that screen has another size or place now. "Save this layout…" keeps them too.
7. **"Keep in view" is for one tab at a time.** A second one takes its place, and the first goes back into the row. In the smallest window, where only one fits, it becomes a button at the edge that brings it up.
8. **What it doesn't do.** Dialogs, settings, the first start and the protected pane don't pop out. No agent opens, moves or keeps a window in front; it can only offer a link. In a web browser and on the phone there is "Keep in view" where it fits, and no small windows.
9. **No limit of our own on how many.** What each one needs is measured in Step 1, and said there.

10. **"When Nonlinear opens"** is one line in Preferences > General: **As I left it** (first setting), or one of the saved layouts. With a layout, the other tabs are in the row as they were left, with their drafts and their way back: a layout arranges, and it never closes anything. Under it stand the saved layouts with "Open", "Rename…" and "Delete". *(The owner: "perhaps set custom configurations in their settings?")*
11. **A layout is made by arranging real tabs,** and then "Save this layout…". There is no form in the settings where one puts boxes together: that would be a second way to the same thing, without seeing what it does. ⌘K opens a layout by its name, and it can be pinned to the sidebar, as now.
12. **It isn't called a pin.** "Pin tab" keeps a tab in the row and "Pin to sidebar" puts a link there. A third thing by that name couldn't be told apart.

**"Waiting on you" as a small window** is the one to try first after Chats: the questions of all agents in front of whatever else is open, answered without changing the app. A question that needs the protected pane still opens there.

- [ ] **Step 1. Try it on a real Mac,** with the trial form: (a) a window that stays over our own windows only. `parent` of Tauri makes a child window, and the Mac moves that along with its parent, so compare it with changing the level when Nonlinear becomes active and inactive; (b) a main window in full screen, and two Spaces; (c) a second screen that is unplugged; (d) memory and work of five small windows for an hour. Write down what was seen.
- [ ] **Step 2. Draw it:** `PopOutChats`, `PopOutMenu`, `PopOutWaiting`, `KeepInView`, `KeepInViewSmall`, `LayoutsSet`.
- [ ] **Step 3. Keep in view** in `web/src/screens/tabs`: one tab of the row can have it. `opens_beside_what_is_kept`, `a_second_one_takes_its_place`, `the_smallest_window_has_a_button_for_it`, `its_draft_stays`, `it_is_there_again_after_quitting`.
- [ ] **Step 4. Pop out:** `OwnWindow` of Chats made general, sizes for each kind of screen in `windows.rs`. `popping_out_moves_and_never_copies`, `back_in_its_old_place`, `opening_it_again_brings_its_window_forward`, `dialogs_and_settings_stay`, `a_closed_one_comes_back_with_its_draft`.
- [ ] **Step 5. In front, and back after a restart,** as Step 1 found it works. `comes_back_inside_a_screen_that_changed`, in `windows.rs` with made-up screens.
- [ ] **Step 6. "When Nonlinear opens"** in `web/src/screens/preferences`, on the page General, kept with the other preferences: `as_i_left_it_is_the_first_setting`, `a_layout_at_the_start_keeps_the_other_tabs_and_drafts`, `a_deleted_layout_opens_as_i_left_it`.

### Task 15: The menu bar's list

“Show in the menu bar” switches the entire item on or off. Beside the icon choose “How many wait for you” (first setting), “The issue in work” (the unfinished issue most recently changed by an agent across all windows, icon alone if none) or “Nothing” (icon alone).
**Files:** Create: `crates/app/src/waiting_menu.rs`. Modify: `crates/app/src/menu.rs`. Test: in `waiting_menu.rs`
**Interfaces — Consumes:** `Bar` and `Entry` in `menu.rs`: the menu has a line "Waiting on you" with a number already. **Produces:** `lines(waiting: &[AskView], inbox: &[InboxLine], titles: bool) -> Vec<Line>`, pure; `Line { text: String, address: String }`.
- [ ] **Step 1: Write the failing tests:** up to 10 that wait, the oldest first, then up to 5 unread from the inbox, then "And 4 more…"; a title is cut after 60 characters, never inside an emoji; `&` in a title is shown (Tauri's menus swallow a single one, `docs.rs/tauri`, `MenuItem`); without titles there are only numbers and kinds; an address holds only IDs; nothing waits: "Nothing is waiting for you."; 100 changes in a second make one new menu; "Practice" never shows in it.
- [ ] **Step 2: Implement.** A click opens the window at that place; answers are given there. The page about it says where the Mac lets people hide the icon: System Settings, Menu Bar, "Allow in the Menu Bar".
- [ ] **Step 3: Commit.** `git commit -m "app: list what is waiting in the menu bar"`

### Task 16: The small window, from any app
**Files** — `crates/app/src/{hotkey,mac,app,windows,menu}.rs`, `crates/server/src/{desk,window,call}.rs`, `crates/wire/src/window.rs`, `web/src/screens/{quick,new,preferences,command}/`. Tests in `hotkey.rs`, `crates/app/tests/tries.rs`, `crates/server/tests/window.rs`, `web/tests/{quick,real}.spec.ts`.
**Interface** — `Desk::quick(Quick) -> Result<QuickReply, String>` handles the window and its shortcut. Only the main window can set the shortcut. The Mac keeps it after the test press arrives. Test copies never register one.
- [x] **Step 1: Check the keys.** A shortcut needs ⌘ or ⌃. The picker explains conflicts, warns about VoiceOver and refuses media keys. The old shortcut stays until the new one arrives. The test expires after 15 seconds. Turn off releases the shortcut.
- [x] **Step 2: Write browser and window tests.** The gallery covers the keyboard, matches and confirmation. The live browser test covers reopening a draft, a refusal, filing once and opening a match. `quick_add_keeps_its_draft_and_has_its_own_key` checks the window with the main window hidden. Both live tests still need a run.
- [x] **Step 3: Implement.** The same web app at `/quick` has a separate key for reading issues, saving drafts, filing and controlling this window. `windows::build` applies the usual protections. `StandIn` records `Quick` requests. The shortcut starts off. File, the menu bar and ⌘K can open the window without it.
- [ ] **Step 4 (owner):** Choose the combination, and use it from three apps, one of them in full screen.
- [ ] **Step 5: Commit.** `git commit -m "app, web: add an issue from any app"`

### Task 17: Prove it
**Files:** Create: `web/tests/stage-4.spec.ts`, `docs/notes/stage-4-results.md`
- [ ] **Step 1:** 5,000 issues, 5 own fields on each, 3,000 links, 400 dates: every layout opens within a second in the real app and scrolls or drags with no frame over 32 ms. The same with 20,000, written down, not required.
- [ ] **Step 2:** One change by an agent shows in all six layouts, in two windows, within a second.
- [ ] **Step 3:** Every screen of 1b and of this stage with three looks: stamp icons with a different font for each job; yarn icons with the widest font; the ugliest colors that `fix` can make. No text cut off, nothing unreadable.
- [ ] **Step 4:** On a fresh Mac user: everything here is used once, and what the Mac asked is written down. Expected: nothing beyond 1b's notices.
- [ ] **Step 5 (owner):** Without a manual: make a look of your own and save it; plan a week on the calendar; add a field; find the longest chain; write an issue from another app. Each stop is a finding.
- [ ] **Step 6:** Back up, put back into a scratch folder, compare: looks, fonts, views, fields. **Commit.** `git commit -m "docs: record what stage 4 proved"`

## Settled with 1b on 2026-12-26
Built as agreed: `edit` takes a list, each issue with its own `from`; `arrange` is given today's date; `--ko` is one of the color names; the seven fonts have names of their own. Different from what was agreed: `Filter` and `View` are in TypeScript only (Task 5), and two functions, not one, say which files have to stay (Task 6).

## What this plan leaves for later
Notices about a saved view, snoozing a line in the inbox, saved views and the new layouts on the phone: when somebody misses them. Checks as a column (3). Boxes placed by hand (8, the canvas). Estimates, milestones, dependencies between projects and Linear's project graph (9a). Emoji of one's own, WOFF files and a text size for each part: when somebody misses them too.

**Found on 2026-12-26 in Linear's own pages,** when somebody looked whether our list is still whole. None of it is in a task yet. Each needs a word of the owner, a drawing and a place:

| What | Where it would go | What to think of now |
|---|---|---|
| Filters with "or" between conditions, also inside each other | 5, 9 | Today all conditions have to hold, and "or" is only among the values of one. Task 5 gives `View` a number for its form, so that this can come later without breaking what is saved |
| A notice when something enters a saved view | 5, with the inbox | `views_saved::matching` in Rust can match open issues. Linear has it since February 2026 |
| A reminder that leaves the issue in sight (snooze hides it) | 3, 9 | The same time and the same waking as snooze. Cheap if it is made together with it |
| How long an issue has been in its status, to sort and filter by | 3, 5, 10 | The history has all that is needed |
| A second grouping on the board, and groups in one's own order | 5 | `groupBy` is one value today |
| A quick look at an issue with the space bar | 1b's list, or 10 | |
| A look as one line of text, to copy and paste | 6, 8c | A look is one piece of JSON already. What is pasted is checked like one that is set, and own fonts stay out of it. As a file: 9e, Task 10d |
