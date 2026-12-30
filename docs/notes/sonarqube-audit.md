# SonarQube audit: what is worth fixing

Written on 2026-12-30, on the code of `main` at commit 65e8ce56. Nothing in the code was changed for it.

**In short.** The project's SonarQube Cloud page shows 12,634 open issues. That number is real, but it
says little about the code that ships:

| Where the issues are | Issues | Worth fixing? |
|---|---|---|
| `docs/mockups/` (the drawings and the Python that makes them) and `docs/notes/` | 10,404 | No. Drawings and trial scripts, not code that ships |
| The code, in rules about style, taste and tests | 2,159 | No, one by one. Better to turn those rules off (see the end) |
| The code, in rules that SonarQube calls bugs or holes | 71 | A handful. Nearly all are rules that don't know the context |

After reading every bug and hole by hand, and the risky kinds of the rest, **five things are worth a
change**, and none of them is urgent. Nothing that SonarQube found can lose work, leak a key, or let
somebody in.

## How this was done

- **SonarQube Cloud.** The project already has a page there, analyzed automatically from GitHub. The
  page is public, so all 12,634 issues were read through its API. This is the main source: Cloud has
  more rules than the free server, for Rust, shell scripts and GitHub workflows too.
- **A free SonarQube on the side**, to check Cloud's findings: SonarQube Community Build 26.10, run in
  a throwaway container with SonarScanner 8.5, on `crates/`, `web/`, `online/` and `scripts/`, with
  tests marked as tests and `docs/` left out. It found 87 issues, all of them also on Cloud. It found
  nothing in Rust, because its Rust rules are fewer, and Clippy already runs with `-D warnings`.
- **By hand.** Every one of the 71 bugs and holes was read in its place, and so were the rules that
  often hide a real mistake (sorting in place, a statement that only looks conditional, identical
  branches, tests without assertions, functions passed straight to `.map`). The four slow regular
  expressions were timed in Node on hostile text, and each proposed rewrite was checked against the
  old one on 200,000 random strings.

The words SonarQube uses: a **bug** is code it thinks does the wrong thing; a **vulnerability** (here
"hole") is code it thinks someone could attack; a **code smell** is code it thinks is harder to read or
change. Each finding names its **rule**, such as `typescript:S2871`.

## Worth fixing

### 1. Four regular expressions take seconds on very long text

A regular expression (a pattern that text is matched against) can be written so that the work grows
with the *square* of the text's length. Doubling the text makes it four times slower. That is called
**super-linear** or **quadratic** time, and on hostile text **ReDoS** (a regular expression denial of
service). Here the only text is the owner's own, so nobody can attack with it. But a big paste would
freeze the window: about half a second at 40,000 characters, and about 50 seconds at 400,000.

Each rewrite below gives **exactly the same result** as the old one on 200,000 random strings, and
takes under 2 ms on 400,000 hostile characters. They are drop-in changes.

| Where | What it does | Now | Instead |
|---|---|---|---|
| `web/src/screens/issue/in-place.tsx:257` and `web/src/screens/new/draft.ts:126` | Makes one line of a title | `text.replace(/\s*[\r\n]+\s*/g, ' ')` | `text.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run))` |
| `web/src/screens/table/typed.ts:17` | Tells whether a link is a whole address | `/^https?:\/\/[^\s/]+\.[^\s]+$/i` | `/^https?:\/\/(?=[^\s/]+\.\S)\S+$/i` |
| `web/src/screens/chats/words.ts:288` | Reads a typed number | `/^-?(?:\d+\.?\d*\|\.\d+)$/` | `/^-?(?:\d+(?:\.\d*)?\|\.\d+)$/` |

Why the old ones are slow, in one line each: in the first, `\s*` can swallow every space and then give
them back one at a time, from every starting point. In the second, `[^\s/]+` and the `[^\s]+` after the
dot both want the same letters. In the third, `\d+` and `\d*` can split a row of digits in every way.
The new ones leave each character only one way to be matched.

Rule: `typescript:S8786`. **Effort:** minutes. Add a test with 100,000 spaces or digits for each, so
it can't come back.

### 2. Label groups are sorted with capitals first

`web/src/screens/issues/display.tsx:38` sorts the names of label groups for the "Group by" menu with
plain `.sort()`. That compares character codes, so "Zone" comes before "area", and "Écran" comes after
"zebra". Everywhere else the window sorts names for people.

**Fix:** `.sort((one, other) => one.localeCompare(other))`.

The same rule (`typescript:S2871`) also flags `web/scripts/licenses-page.ts:182`, where the names of a
package's authors are sorted for the Licenses page. There use `localeCompare(other, 'en')`, so the page
comes out the same on every computer. The other seven flagged sorts only need *some* fixed order
(for comparing, for a cache key, for a file that a test reads), and plain `.sort()` is right there.

### 3. The explanation of a greyed-out control may not stay when you point at it

In `web/src/parts/off.tsx:100`, the tooltip that says why something can't be used has
`onPointerEnter={() => { setShown(shown) }}`. It seems meant to keep the tooltip open when the pointer
moves from the control onto it. But leaving the control already set `shown` to `null` (line 117), and
React has drawn that before the pointer gets to the tooltip. So this sets `null` to `null`, and does
nothing. Setting a state to the value it already has never changes anything in React.

**Not proven.** This was read, not tried. **Check:** in the gallery, point at a greyed-out control, then
move onto its tooltip. If it vanishes and should stay, keep it open with a short delay on leaving,
or with react-aria's own `TooltipTrigger` handling, instead of this handler. If it is meant to
vanish, take the handler out. Rule: `typescript:S6443`.

### 4. `npx` in two workflows could download a program

`.github/workflows/ci.yml` lines 236, 419 and 421 run `npx playwright …` and `npx vite …`. Both are in
`web/node_modules` after `npm ci`, so today `npx` runs those. But if a name were ever missing, `npx`
would quietly download the newest one from npm and run it, outside the lock file. **Fix:** `npx --no
playwright …` and `npx --no vite …`, which fail instead of downloading. Rules: `githubactions:S6505`
and `S8543`.

The other ten workflow findings say `npm ci` should have `--ignore-scripts`. They are wrong here:
`web/.npmrc` and `online/.npmrc` already have `ignore-scripts=true`.

### 5. A line in the gallery that reads as if it were all one `if`

`web/src/gallery/phone.tsx:351` has `if (…) comeBack(…); over(); if (step > 0) goTo(…)` on one line.
Only `comeBack` depends on the `if`, and `over()` always runs. That is probably what is meant, but it
reads the other way. **Fix:** braces and one statement per line. Gallery only, nothing ships with it.
Rule: `typescript:S2681`.

## Looked at, and not worth fixing

Each of these was read in its place. "False alarm" means the rule doesn't know something that the code
or a comment beside it says.

| Rule | Found | Why not |
|---|---|---|
| `typescript:S6759`, `S3358`, `S4782`, `S4624`, `S7747`, `S6582` and 43 more about style | 1,533 | House style. Read-only props, nested `? :`, `\| undefined` written out, and so on. Changing them changes nothing that anyone sees |
| `typescript:S3776`, `rust:S3776` (cognitive complexity) | 179 | Long functions. Worth keeping in mind when a function is changed anyway, not a reason to change one |
| `shell:S7688`, `S7679`, `S7684`, `S1192`, `S1066` | 147 | Style in shell scripts (`[[` instead of `[`, and so on). `test-guards.sh` and the rest work, and are tested |
| `typescript:S6767` (prop never used) | 106 | False alarm. Checked by hand: the props are used, through `{...props}` or in interfaces that aren't a component's props |
| `typescript:S6848`, `S6847`, `S1082`, `S6845` (keyboard and screen readers) | 45 | False alarm. Most are a `<div>` that hears ⌘↩ from the text field inside it, which keyboards and screen readers handle well. The `tabIndex={0}` ones are scroll areas, which have to be reachable by keyboard. The three click handlers each have a keyboard way beside them (a button, or Alt and an arrow on the timeline), as their comments say |
| `typescript:S6479` (list index as `key`) | 28 | Lists of pieces of text that never move about, or that only grow at the end, as an answer does while it is written. An index is a fine key for those |
| `typescript:S2925`, `S8783`, `S5906`, `S1607` (tests) | 55 | Fixed waits and forced clicks in browser tests. Mostly deliberate (a test that nothing happens for a while, or the real clock), and CI passes. Worth a look only if one of those tests starts to fail now and then |
| `typescript:S2871` (sort without compare) | 7 of 9 | Need only a fixed order, not an alphabetical one. The two that are shown to people are item 2 |
| `typescript:S8786` (slow regular expression) | 9 of 13 | Text from our own build, or capped first: `heard.ts` reads at most 2,000 characters of an answer, too few to be slow. The four that matter are item 1 |
| `typescript:S7739` (`then` on an object) | 7 | An object with a `then` function is taken for a promise by `await`. None of these is ever awaited or returned from an `async` function. Worth keeping in mind, not changing |
| `typescript:S4043` (sorts or reverses in place) | 8 | Every one sorts an array that the same function has just made, so nothing outside changes |
| `typescript:S2699` (test without assertion) | 6 | False alarm. The tests wait with `until(…)`, which fails the test if it never happens. One checks only that `store.watch` doesn't throw, which is an assertion too |
| `typescript:S6959`, `S7727` | 3 | False alarm. The `reduce` calls are on lists that are never empty, and the functions passed to `map` and `filter` use the index on purpose |
| `javascript:S905` (`crates/app/src/leaving.js`) | 1 | False alarm. The file is one function that the app hands to the window to run |
| `css:S4649` (`web/src/phone/phone.css:15`) | 1 | False alarm. `font: -apple-system-body` is the one way to ask an iPhone for its text size, as the comment beside it says |
| `css:S9441` (`font-display: block`) | 8 | The fonts come with the app, from the disk, so there is no wait to hide |
| `typescript:S5443`, `S4036`, `tssecurity:S8707` | 5 | False alarm. A made-up `/tmp` path shown in the gallery, and scripts for building that read files of our own |
| `shell:S5332` (`http://`) | 13 | False alarm. Made-up addresses in `scripts/test-guards.sh`, which tests the check for addresses |
| `shell:S6505` | 1 | False alarm. `scripts/build-app.sh` runs `npm ci` in `web/`, where `.npmrc` already says `ignore-scripts=true` |
| `rust:S7450` (`crates/server/src/lib.rs:245`) | 1 | On purpose. `let _ = at_work.write().await` waits until all running work has let go, then lets go at once. `drop(at_work.write().await)` would say the same more plainly, if that is wanted |
| `rust:S9168` (`mem::forget` in `watch.rs:490`) | 1 | On purpose. It defuses a guard that only holds a reference, so nothing leaks |
| `rust:S9334` (`edit_forms.rs:52`) | 1 | On purpose. The comment says the field has to be there, and `#[serde(default)]` would let it be missing |
| `rust:S7487`, `S7488` (blocking in async code) | 7 | Only in tests, and on purpose: one says everything there runs on one thread |
| `rust:S2612` (file permissions) | 2 | `0o644` for a saved file and `0o755` for a test script are the usual ones |
| `rust:S2208`, `S1612`, `S4325` | 21 | `use super::*` in test modules is usual Rust. The rest is style |
| `plsql:*` | 4 | False alarm. SonarQube took SQLite table files for Oracle's PL/SQL |
| `typescript:S1871`, `S1994`, `S2234`, `S4144`, `S2301`, `S6478`, `S6481` | 17 | Read and fine: identical branches that each close the same thing, loops that stop on purpose by another condition, arguments swapped on purpose to sort downward, render props, and small costs of drawing |

## Making the SonarQube page useful

As it is, the page buries the five things above under 12,000 others. Three changes would fix that:

1. **Leave out `docs/`.** Put a file `.sonarcloud.properties` at the top of the repository. SonarQube
   Cloud reads it at its next analysis. It takes about 10,400 issues away at once, and marks tests as
   tests so they are judged as tests:

   ```properties
   sonar.sources=crates,web,online,scripts
   sonar.tests=crates,web,online
   sonar.test.inclusions=crates/*/tests/**,crates/**/*_tests.rs,web/tests/**,web/src/**/*.test.ts,web/src/**/*.test.tsx,online/test/**
   sonar.exclusions=crates/*/tests/**,crates/**/*_tests.rs,web/tests/**,web/src/**/*.test.ts,web/src/**/*.test.tsx,online/test/**,web/fonts/**,web/unicode/**
   sonar.sourceEncoding=UTF-8
   ```

   `sonar.sources` and `sonar.tests` take folders only, without `*`. The patterns go into the
   inclusions and exclusions. The same can be set on the page under **Administration → General
   Settings → Analysis Scope**, but the file wins if both exist.

2. **Turn off the rules of taste** that don't fit this project's style, in a quality profile of your
   own (**Quality Profiles → Copy** "Sonar way", then deactivate). The biggest are `typescript:S6759`,
   `S3358`, `S4782`, `S6767`, `S4624` and `shell:S7688`, together 1,452 issues.

3. **Mark the rest of the false alarms** above as "False positive" on the page, so they don't come back.

After that, a new finding on the page is likely to be worth reading.

## Reading the numbers on the page

The page rates reliability and security "E". A rating is set by the single worst finding: one
"critical" bug or hole makes it E. Here those are the sorting rule (`S2871`) and a made-up `/tmp` path
in the gallery (`S5443`). Neither is a real problem, so the letters say less than they seem to.

## To repeat this

Cloud's numbers come from its public API, for example
`/api/issues/search?componentKeys=<project key>&resolved=false&types=BUG`. Pages hold at most 500
issues and a search at most 10,000, so ask for bugs, holes and code smells one after another.

The check on the side ran SonarQube Community Build 26.10 (`sonarqube:26.10.0.133078-community`, the
last free version with Rust built in) and `sonarsource/sonar-scanner-cli` 8.5 in Docker, with the
properties above plus `sonar.rust.clippy.enabled=false`. Docker is needed, and nothing is sent anywhere.
