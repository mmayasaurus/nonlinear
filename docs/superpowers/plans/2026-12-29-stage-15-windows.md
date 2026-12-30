# Stage 15: a Windows version. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The same Nonlinear on a Windows PC, for nothing: first the core, the server and `non`, tried in a browser, then the Windows app.

**Architecture:** Whatever differs by system lies behind one function, and no caller asks which system it is. The calls of Windows that Rust's own library doesn't have stand in one new small crate, `crates/win`, because the workspace forbids `unsafe` and no file can take that back. The page knows its platform once and has every key from one list. The app keeps its Mac layer and gets a second one, on Tauri and WebView2.

**Tech Stack:** That of today. New, for Windows only: `process-wrap` 11.1 and `windows-native-keyring-store` 1.1, and `keyring-core` again if that one needs it (stage 1c takes it out). In `Cargo.lock` already: `windows-sys` 0.101, `windows` 0.62, `windows-registry` 0.6, `dunce` 1.0. The licenses of all seven are on our list.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, parts 2.1 and 2.13 ("15. A Windows version"). Builds on [Where it runs](2026-12-27-where-it-runs.md), Task 13 (the core on Linux, which is built) and on [Stage 13](2026-12-27-stage-13-for-everybody.md) (the table of settings, downloads).

**In plain words, for the owner:** Nonlinear on your Windows PC. First the engine and the command `non` work there, with the keys and words of Windows, and you try the board in Edge with made-up work. Then comes the app. It costs nothing.

## What the owner gets

- **After Tasks 6 and 7, a first try in Edge,** on a folder for tests. Agents claim issues, worktrees are watched, and going back works. It isn't for everyday work yet: only the finished app opens the everyday folder, looks at your AI programs, and keeps keys of other services in Windows' own vault.
- **After Task 9, the app:** an icon beside the clock, notices, the Recycle Bin, a start at sign-in, and an installer that needs no administrator.

**It works when:**

1. 200 `non.exe` claim one issue at once: one gets it, and 199 end with exit code 2 and the name of the one who has it.
2. Going back to a backup is stopped hard 300 times, and there is always one whole data folder.
3. Only the signed-in person can read the data folder. Keys of other services are in Windows' vault, and in no file or backup.
4. A check of an AI program that is ended takes everything along that it had started. Whoever ends `non run` ends the program, as on the Mac.
5. Every key works in Edge and in the app, and nothing is cut off at 960 by 640 in Lexend.
6. No script in a window can call another computer or reach the app.
7. The owner has ticked the list in Task 10 on a real PC.

## What only the owner can decide

All four cost nothing, and none is urgent.

| Question | My pick | If you say nothing |
|---|---|---|
| **1. May the first version be without a signature?** A signature proves who made a program. Without one, Windows shows "Windows protected your PC" at the first start, and you press "More info" and "Run anyway" | **Yes,** for you and people who know that warning. Before strangers get it, ask SignPath Foundation, which signs open projects for nothing. Windows then names it as the publisher, not you | It stays without one |
| **2. Which Windows?** | **Windows 11, and Windows 10 in its last version (22H2), on an ordinary PC (x64).** Microsoft ended its support for Windows 10 in October 2025, but keeps Edge and what our window needs up to date there until at least October 2028. PCs with an ARM chip come later | The same |
| **3. Do you try it in the browser before the app is built?** That takes about an hour of yours | **Yes.** What goes wrong with disks, keys and AI programs shows there first | Building waits before Task 9 |
| **4. If "Smart App Control" is on on your PC, may it be off while you try?** It blocks every program without a signature, also one that was built on that PC, and has no exception for one program | **Look first:** Windows Security, App & browser control. If it is on, turn it off for the trials and on again afterwards. Newer Windows 11 lets you, without setting the PC up anew. Meanwhile unknown programs aren't blocked; the virus scanner stays on | While it is on, nothing is tried on that PC |

## What costs money, and what doesn't

Building, testing and the download cost nothing: GitHub's Windows computers are free for a public project. A signature, later:

| Way | Cost | What it brings, and what it asks |
|---|---|---|
| **None** *(first)* | $0 | The warning at each new version. Smart App Control blocks it |
| **SignPath Foundation** *(my pick for later)* | $0 | Smart App Control accepts it. The warning can still come until enough people have the app. Asks: an open license, a version that is out already, sign-in in two steps, a press for each version, a page about signing |
| Microsoft Store | $0, since the fee for new accounts is gone | No warning. Only for a package (MSIX) that Tauri doesn't make, so it is work of its own, and your name stands there |
| Microsoft's Artifact Signing (was "Trusted Signing") | about $9.99 a month | Single persons only in the USA and Canada. Your legal name is in the signature. The warning stays at first |
| A certificate from a company | about $150 to $400 a year and more | The same warning at first, also with the dear kind |

## The words

- **WebView2:** what shows our page in a Windows app: Microsoft Edge without its frame.
- **Credential Manager:** Windows' vault for passwords, as the Keychain is on a Mac.
- **Access list:** says for each file who may open it. The numbers of Unix, such as `0600`, mean nothing on Windows.
- **Job:** a box for programs. Close it, and all in it ends.
- **The mark on a download** (`Zone.Identifier`): a hidden text at a file from elsewhere, so that Windows asks before it runs it.
- **SmartScreen, Smart App Control:** the first warns of an unknown program, the second blocks it.

## What was decided, and why

### What only a Mac or Unix has today

A search for Unix and Mac calls finds 130 of our 484 Rust files: 36 of 232 outside the app, 7 of 30 in it (others go by `mac.rs`), 87 of 222 tests. On the page, 21 files look at `metaKey`:

| What | Where | On Windows | Task |
|---|---|---|---|
| Folders for data and accounts | `wire/src/server_file.rs`, `core/src/{home,room,sizes}.rs`, `server/src/programs.rs` | `%USERPROFILE%\AppData\Local\Nonlinear Data` and `…\Nonlinear Accounts`. Not `…\Nonlinear`: the installer puts the program there | 2 |
| Which file is which, second names, same disk | 14 files, such as `core/src/{home,room,go_back}.rs`, `server/src/{copies,watch}.rs`, `non/src/from_where.rs` | Volume and a 128-bit number (`FileIdInfo`). 64 bits aren't enough on a Dev Drive | 2 |
| Who may read | 20 files with `mode(0o700)`, `0o600` and the like | An access list on the data folder, which what is made inside inherits, and one on each folder and file beside it | 2 |
| Names safe from a power cut | Seven places that open a folder to sync it | See "Where a mistake loses work" | 2, 3 |
| Moves that never write over anything, two things that change places | `core/src/{go_back,backup_let_go}.rs`, `server/src/settings_file.rs`, `app/src/link.rs` | `MoveFileExW`, `ReplaceFileW`, and a note beside the folders | 3, 4 |
| Room on the disk, a clock that knows sleep, files that are only in a cloud | `core/src/{room,clock,backup_let_go}.rs` | `GetDiskFreeSpaceExW`, `QueryUnbiasedInterruptTime`, `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` | 3 |
| Starting and ending programs | `server/src/{programs,gh,git,lib}.rs` | Jobs, by `process-wrap`; threads that read; Ctrl-C, Ctrl-Break and the closed window | 4 |
| Watching worktrees | `server/src/watch.rs` | `notify` does it. `GetDriveTypeW` says what is a network drive. No limit on open files | 4 |
| Keys of other services | `server/src/safe.rs` | Credential Manager, by `windows-native-keyring-store`, behind `Safe` alone | 5 |
| The mark on downloads, names of copies | `server/src/{downloaded,copies}.rs` | `Zone.Identifier`; names that Windows forbids get others | 5 |
| `non run`, its companion, open files, `non mcp` | `non/src/{run,follow,from_where,output,once}.rs` | Stay and wait; a handle to the program; `GetFinalPathNameByHandleW`; `SetStdHandle` | 6 |
| Hooks | `wire/src/hooks.rs`, `server/src/hooks.rs`, `non/src/hooks.rs` | Without a shell in Claude Code; `commandWindows` in Codex | 6 |
| Keys and words | 21 files of `web/src/`; about 115 lines of sentences in Rust | One list each | 7 |
| Window, notices, tray, sign-in, installer | `crates/app` | WebView2, WinRT, Tauri's parts | 9 |

**Four traps, found by reading:** the lock file is opened with `append` only, and Rust can't lock such a file on Windows. `canonicalize` (18 places) gives `\\?\C:\…` there, which other programs may not understand. `Instant` counts sleep on Windows, and not on a Mac. SQLite opens its files so that nobody can move them meanwhile.

### One place for each difference

- **`crates/win`** (new): only for Windows, and empty everywhere else. The one crate besides the app that may use `unsafe`, and only where neither Rust's library nor a package here has a safe way: `deny` in its own `Cargo.toml`, `allow` at the top of its one file, a `SAFETY:` line at each call, safe functions to the outside. All others keep the workspace's `forbid`. Task 2 writes this exception into `AGENTS.md`, in the commit that makes the crate.
- **`wire/src/system_paths.rs`** (new): folders, which file it is, who may read, names.
- **`core/src/swap.rs`** (new): moves and swaps. **`server/src/proc_group.rs`** (new): programs and how they end. **`non/src/os.rs`** (new): what `non` asks of the system.
- **`server/src/safe.rs`, `downloaded.rs`:** stay, with a part for Windows.
- **`app/src/platform/`** (new): `mac.rs` moves there unchanged, `win.rs` is new.

Nothing else imports `std::os::unix`, `std::os::windows`, `nix`, `rustix`, `objc2` or `windows-sys`.

### Where a mistake loses work or opens a door

1. **A file that is saved.** As today: a new file beside it, written and synced, then put in its place. After a power cut the old or the new name is there, by NTFS' log. Whether the *newest* save can be undone is said nowhere. So `sync_folder` opens the folder with write access and `FILE_FLAG_BACKUP_SEMANTICS` and syncs it, if Task 1 shows that Windows takes that, and does nothing otherwise.
2. **Two folders that change places** (going back). Windows has no call for it, its old way with transactions may go, and a folder can't be moved while anything in it is open. So:
   - A lock file beside both folders is taken, and a note `.going-back-<name>.json` is written there and synced: the names of the data folder and the copy, the name to wait under, and the identity of the original and of the copy (the disk and the 128-bit number, `FileIdentity`). It has names only and no paths, and only this person may write it. It gets its name by a move with `MOVEFILE_WRITE_THROUGH`, which comes back once it is on the disk, so no folder has to be synced for it.
   - Store and data folder are closed. The data folder gets the waiting name, then the copy gets its place, both with `MOVEFILE_WRITE_THROUGH`. Then the note goes, and `go_back.rs` goes on as on the Mac.
   - If a move is refused, say because of a virus scanner, it is tried again for ten seconds, or as long as is set. If the second one still fails, the first one is taken back, and everything is as it was.
   - Each start looks for that note before it opens or makes anything. With no data folder there, it puts the copy in its place if the note fits, and otherwise the original. **The note fits** if all of this is so: every name in it lies right beside the data folder and is no link; what waits has the identity that the note gives the original; what stands under the copy's name has the identity of the copy; and the copy passes the checks that going back made before. If not even the original is there under the identity of the note, nothing is moved, and the start says what it found. After a crash nobody knows more than the disk says, so all of it stands in the note, and a forged one can't bring in a folder from elsewhere.
   - **A start doesn't count on the note.** The name to wait under is always `.waiting-<ending>`. With no data folder and no note that can be read, the start looks for such a folder before it makes one. If there is just one, and it is no link, belongs to this person and has a database, it is the original and gets its place back. Otherwise nothing is made or moved, and the start says what it found. Only where nothing waits does an empty data folder begin.
3. **One owner of the data folder.** `nonlinear.lock` is opened with `read(true).append(true)`. The lock is on the bytes, and whoever only asks which file it is reads none. After a hard stop Windows lets go of it a little later, so the second that `lock_soon` waits stays. Windows can't lock a folder. For the folder of an account it is a file `<name>.lock` beside it; on the Mac and Linux it stays the folder.
4. **Who may read.** The data folder gets an access list of its own: this person and `SYSTEM`, nobody else, nothing inherited from above. **What lies beside it inherits nothing from it,** so it gets the same list in the moment in which it is made: the copy that going back prepares, the note and the lock of a swap, the folders of accounts, backups on a second disk. A disk that has no such lists (exFAT) can't keep anybody out: the page says so before a backup goes there. Keys of other services go to Credential Manager, only for the finished app and only in the account's own home. Written with `persistence = local`, or a company's network may carry them to other PCs. A key longer than 2,560 bytes is refused with a sentence.
5. **Ending a program.** A check of an AI program and `git` start inside a job that ends with us. **`gh` is never ended on Windows:** only a hard end is possible there, and its sign-in can be lost by that. As today, no second one starts until it is gone. `non run` stays there as the parent. Its program is tied to it by a job, but what that program starts lives on, as on the Mac.

### Hooks without a shell

Claude Code starts a hook directly if its entry has `args`. Then nothing is quoted, and Git Bash isn't needed. So on Windows the entry is `"command": "C:\\…\\non.exe", "args": ["hook", "--program", "claude"]`, with `"--home", "<folder>"` where the data folder isn't the usual one. A hook that can't be started doesn't hold up the agent, unless it has `"onFailure": "block"`, which ours never has. The one before a command listens to `Bash|PowerShell`: Claude Code has both tools on Windows. Codex has the field `commandWindows` and calls all of them `Bash`. Which shell runs that field: Task 1. There is no setting for a shell.

### Keys

`web/src/keys.ts` stays the one list. Its keys say `Mod`: ⌘ on a Mac, `Ctrl` elsewhere. The app gives `window.givenPlatform` once, like the region. A browser is asked by `navigator.userAgentData`, which Edge and Chrome have, and then by `navigator.platform`.

| What | Mac | Windows | What was read |
|---|---|---|---|
| Command menu | ⌘K | `Ctrl+K` | Edge's own search in its address bar. May a page take it: Task 1. In the app it is ours |
| Undo, select all, send | ⌘Z, ⌘A, ⌘Enter | `Ctrl+Z`, `Ctrl+A`, `Ctrl+Enter` | Nothing in the way outside a field |
| Search in what is shown | ⌘F | `Ctrl+F` | Edge's search. Off in the app |
| Back, forward | ⌘[ and ⌘] | `Alt+←` and `Alt+→`, also while a card or a bar has the focus | Edge's own. Off in the app |
| Move a card (9h, Task 7) | ⌥ and an arrow | `Shift+Alt` and an arrow | `Alt` and an arrow is Back and Forward everywhere on Windows |
| Move a bar on the timeline by a day, or only its end (stage 4, Task 12) | ⌥ and an arrow, ⇧⌥ and an arrow | `Shift+Alt` and an arrow, `Ctrl+Shift` and an arrow | The same reason. `Ctrl+Alt` is AltGr, so it isn't used |
| Tabs (stage 4, Task 14) | ⌘T, ⌘W, ⇧⌘T, ⌃Tab, ⌘1 to ⌘9 | `Ctrl+T`, `Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Ctrl+1` to `Ctrl+9`, from the app's menu | In Edge they stay Edge's, which has tabs of its own. There no page of ours shows them |
| Another window, choose a row | ⌘ and a press | `Ctrl` and a press | On a Mac `Ctrl` and a press is the other button. `popup.tsx` and `in-place.tsx` go by that, and mustn't on Windows |

In the app the browser's own keys are off (`browser_accelerator_keys(false)`): search, print, reload, zoom, back and forward. In Edge `/` opens the search if `Ctrl+K` can't be had. `takenOnWindows` lists what stays Windows' and Edge's, but for those that the app's menu gives to Tabs: `Alt+F4`, `Alt+Tab`, `Ctrl+W/Q/N/T/R/O/L/H/J/U`, `Ctrl+Shift+T/I/Z`, `F5`, `F12`, `Ctrl++`, `Ctrl+-`, `Ctrl+0`, `Ctrl+C/X/V/Y`. A letter with AltGr comes as Ctrl and Alt, and is never a key of ours. `Ctrl+F`, `Ctrl+S` and `Ctrl+P` are ours where a screen of ours answers them (search in what is shown, save a file, find a file by name), as `⌘F`, `⌘S` and `⌘P` are on the Mac; elsewhere they do nothing in the app.

### Tests on GitHub's Windows computers

A free account runs 20 jobs at once, and a pull request has 23 already, so new ones wait in line. Their virus scanner is switched off, and everything runs as administrator: **what a scanner or a second person does can only be seen on a real PC.** Their Bash and Python run our scripts as they are.

| Job | From | Runs | On |
|---|---|---|---|
| `windows` | Task 2 | clippy without the app, and what goes by the system: `wire`, `win`, `linear`, `core` (`--lib`, `before_start`, `files`, `go_back`, `home`, `store`), `server` (`--lib`, `copies`, `removed`, `safe`, `watch`, `window`), `non` (`--lib`, `attaching`, `hook`, `mcp`, `run`), `claims_race`. It grows with each task. 35 minutes | pull requests, `main` |
| `look-windows` | Task 7 | `look.spec`, `texts.spec`, `windows-keys.spec` in Edge (`channel: 'msedge'`, which is there). 30 minutes | pull requests, `main` |
| `windows-pack` | Task 6 | Builds the pages, `nonlinear-server.exe` and `non.exe`, and keeps them as one file for the owner's try | by hand, in `try.yml` |
| `windows-all` | Task 8 | The seven parts of `scripts/rust-part.sh` | `main`, `try/` |
| `win-app`, `win-page` | Task 9 | The installer; the tries about what a page can reach. If no window opens there it warns, as `page` does | pull requests that touch the app, `main` |

### Six rules for new code from today on

1. Paths by `Path` and `env::split_paths`, never by looking for `/`, as `is_there` in `non/src/run.rs` does.
2. Never `File::open` on a folder, and no lock on one. Use `sync_folder`.
3. A name that somebody gave reaches the disk only through one function. Today that is `server/src/copies.rs` alone.
4. A new call of the system goes into one of the places above.
5. No `metaKey` and no `⌘` in a screen. `keys.ts` has both.
6. In a new test a small Rust program instead of `/bin/sh`, `/bin/kill` or `stand_in`, unless it is about a shell.

## What can be set

Rows for stage 13's table. The first choice is in bold.

| Setting | Choices | What can go wrong |
|---|---|---|
| Start when I sign in to Windows | **Off** / on | A program that was moved isn't started. The page says so |
| Let agents find `non` | **Asked once, nothing before a yes** / on / off. It adds the program's folder to your own `PATH` | Another `non` that comes first is started instead |
| Windows' notices | **Off** until you turn them on / on | With "Do not disturb" they wait in the notification center |
| How long to wait for the vault, for an AI program, and for a file that another program holds (going back) | **10, 3 and 10 seconds** / a number / **never give up** (`None`) | With "never", one that hangs holds up the next, or the start |
| "Nonlinear before …", the folder from before a backup came back | Stays for good, as on the Mac. No choice of days: it can hold the only copy of newer work. The page shows where it lies, and only the owner takes it away | It needs room |
| Where the data lies | **`Nonlinear Data`** / another folder, by [Where work is saved](2026-12-27-where-work-is-saved.md), Task 10. For a network drive or OneDrive the page warns and offers backups there. "Use it anyway" stays | "It can break the database" |

## Try these first

Task 1. **G** is GitHub's computer, **PC** the owner's.

| | Question | If not |
|---|---|---|
| 1 | **G:** Do `core`, `server` and `non` build, and do 200 programs claim one issue within 20 minutes? Is there a `python3` in its Bash? | More parts; `python` instead |
| 2 | **G:** Can a folder that was opened with write access and `FILE_FLAG_BACKUP_SEMANTICS` be synced? | `sync_folder` does nothing on Windows, and its comment says so. A swap doesn't need it |
| 3 | **PC,** scanner on: do the two moves of going back hold over 300 hard stops? How often are they refused, and for how long? | A longer wait before giving up |
| 4 | **PC:** Does Windows ask before it opens a file with our mark? What do the mark and the file's number do on a stick with exFAT? | Without a mark no program is handed out there, and the page says why. The older number (`GetFileInformationByHandle`) |
| 5 | **PC:** Which shell runs Codex's `commandWindows`? Does Claude Code start `non.exe` by `args`, and how long does one hook take? What does `non.exe` need of the environment (`SystemRoot`)? | The words for that shell, and by hand from `non hooks show` until then. The companion gets that one variable |
| 6 | **G, PC:** Do ten InPrivate windows each keep a line open to the server? Does a hidden window go on? | A folder of its own for each window (`data_directory`). Microsoft's flag `disable-background-timer-throttling`, else a lock that the page holds (what Tauri names) |
| 7 | **G:** Can a page make Windows look up a name? By `preconnect`, `dns-prefetch`, a link that a script presses. And WebRTC, also from a frame made just now, where our script may come too late. First without a wall, then with a proxy that leads nowhere (`proxy-server`, `proxy-bypass-list`) and WebRTC bound to it, then with a rule for names | The strongest that held. If none does, it stands in `docs/security/windows.md`, and the owner decides |
| 8 | **G, PC:** Is the way from the page to the app shut if `IsWebMessageEnabled` is off before our page loads? | Each window begins empty, is shut, and only then gets its page |
| 9 | **PC:** May a page in Edge take `Ctrl+K`, `Ctrl+F`, `Alt+←`, `Shift+Alt+←`? Do they reach the page in WebView2 with the browser's keys off? Does `Shift+Alt` with an arrow change the language of the keyboard? | `/` in Edge; the event `AcceleratorKeyPressed` in the app. If the language changes: a card is moved from its menu, and the owner picks another key |
| 10 | **G:** Does a WebView2 window open there? | `win-page` warns and stays green |
| 11 | **PC:** Does a notice come from an installed app without a signature, does a press reach us, can it be taken away? | The number in the tray and the page alone |
| 12 | **PC:** Does a folder come back whole from the Recycle Bin? What if it is too big for it, or on a disk without one? | It stays where it is, and the page says so. Never deleted |
| 13 | **PC:** Do the two clocks tell sleep apart, also on a laptop that only half sleeps? | The clock of the day beside them, as after a gap today |
| 14 | **PC:** What happens to unsaved words when Windows shuts down? | The pages save a draft at once at the first word of it |

## Global Constraints

`AGENTS.md`, the plans' README and the design (2.1) hold. This stage is far away, so each task is read against the code first. And:

- **Costs nothing:** no certificate, no card, no fee.
- **Nothing on the Mac or Linux gets weaker,** no test either.
- **`unsafe`** only in `crates/win`, and in the app in `platform/{mac,win}.rs`, `notice_center.rs` and `trial.rs`. `rules.rs` checks the app, `crates/win/tests/rules.rs` the rest. `AGENTS.md` gets the exception for `win` in Task 2, and the app's new file names in Task 9.
- **`deny.toml` gets `x86_64-pc-windows-msvc` first.** Until then no license and no hole of a Windows package is looked at. A license that isn't on the list is the owner's to allow.
- **Every program for Windows passes `check-addresses.sh`.** Lines in `docs/addresses.txt` come with the code that has the address: in Task 9, for `http://tauri.localhost`, and for `https://go.microsoft.com/fwlink/p/?LinkId=2124703`, which the installer asks for WebView2 if that is missing. The installer is packed, so the script can't see that one, and the line is written by hand.

## Review Focus

1. **Going back is cut off between the two moves.** `stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which`, Task 3.
2. **Another person on the same PC reads the board.** `only_this_person_may_read_the_data_folder`, Task 2, and with a real second person in Task 10.
3. **Something that a check started lives on,** and writes into a folder that was just removed. `ending_a_program_ends_what_it_started`, Task 4.
4. **A page gets the window's key out.** `a_page_cant_send_anything_out_in_a_name` and `a_page_has_no_entrance_to_the_app`, Task 9.
5. **The uninstaller or an update takes the data along.** `uninstalling_leaves_the_data`, Task 9.

## File Structure

```
crates/win/                              the calls of Windows itself (2, 3, 4, 6)
crates/wire/src/{system_paths,system_words}.rs folders, files and names; what a thing is called on this system (2, 7)
crates/core/src/swap.rs                  moves and swaps (3)
crates/core/src/before_start_read_me_win.txt   what to do by hand, for Windows (3)
crates/server/src/proc_group.rs          programs, and how they end (4)
crates/non/src/os.rs                     what `non` asks of the system (6)
crates/app/src/platform/{mod,mac,win}.rs, win_notices.rs, win_path.rs   (9)
crates/app/src/sign_in/*.ps1             four sign-ins (9)
scripts/build-windows.sh                 the installer (9). With `addon-worker.exe`, if stage 14 is built by then with WebAssembly
web/src/platform.ts, web/tests/windows-keys.spec.ts   (7)
docs/notes/{windows-trial,windows-results}.md, docs/security/windows.md   (1, 10)
```

## Order

```
1 ▸ 2 ▸ 3 ▸ 4 ▸ 5 ▸ 6 ▸ (owner: try it in Edge) ▸ 9 ▸ 10
└─▸ 7, beside 2 to 6      └─▸ 8, beside the try
```

The browser first: what could lose work or show a key lies in `wire`, `core`, `server` and `non`, and needs no window.

---

# The tasks

### Task 1: The trials

**Files:** Create: `docs/notes/windows-trial.md`. The tries themselves stay outside the repository, or on a `try/` branch.

- [ ] **Step 1:** Rows 1, 2, 6, 7, 8 and 10 on GitHub.
- [ ] **Step 2 (owner):** The rest on the PC, about two hours in all. First whether Smart App Control is on. An agent says what to press.
- [ ] **Step 3:** Each answer as **seen**, **read** or **not known**. What failed changes the task that stands on it, in this file. **Commit:** `git commit -m "docs: record what the Windows trials showed"`

### Task 2: Which file, whose folder, who may read

**Files:** Create: `crates/win/`, `crates/win/tests/rules.rs`, `crates/wire/src/system_paths.rs`, `crates/wire/tests/system_paths.rs`. Modify: `AGENTS.md` (where `unsafe` may stand), `Cargo.toml`, `deny.toml`, `scripts/rust-part.sh` (the list of crates), `ci.yml` (`windows`), `crates/wire/src/{lib,server_file}.rs`, and what uses a mode or a file's number in `crates/core/src/`. Test: also `crates/core/tests/{files,home}.rs`

**Interfaces. Produces** in `crates/win` (Windows only; each gives `io::Result` unless it says otherwise):

```rust
pub struct Identity { pub volume: u64, pub id: u128, pub links: u32 }
pub fn identity(path: &Path, follow: bool) -> Identity;             // GetFileInformationByHandleEx
pub fn make_private(path: &Path, what: Kind);                       // a folder or a file, new or there: this person and SYSTEM, protected
pub fn who_may(path: &Path) -> (String, Vec<String>);               // the owner's account number, and of all who may open it
pub fn home_of_the_account() -> PathBuf;                            // GetUserProfileDirectoryW, whatever USERPROFILE says
```

in `wire::system_paths`, for every system: `everyday_folder()`, `accounts_folder()`, `file_identity(path) -> io::Result<FileIdentity>`, `is_same_path(a, b) -> bool`, `real_path(path)` (by `dunce`, so without `\\?\`), `make_private_dir(path)`, `private_file_options() -> OpenOptions`, `sync_folder(dir)`, `sqlite_address(db) -> String`, `max_database_path() -> usize`, `safe_copy_name(name, room) -> String`, `find_program(folders, name) -> Option<PathBuf>`. `core::disk` keeps its switch for tests and calls `sync_folder`. `FolderId.inode` becomes a `u128`, as text in `server.json`.

**How:** The folder goes by `USERPROFILE`, as it goes by `HOME` on the Mac, so that one variable is enough for a test. A path for SQLite is `file:///C:/…`; one on a network drive without a letter SQLite refuses itself. The path of a database can have 251 characters: 260 with the end, less SQLite's `-journal`. `find_program` takes `.exe` before `.cmd`. Rust's own documentation says that its way to start a `.cmd` may go. So where only that is there, the page names the maker's own installer.

- [ ] **Step 1: Write the failing tests:** `only_the_app_and_win_may_use_unsafe` (on every system: each other crate takes the workspace's lints, and `win` allows it in one file, with a `SAFETY:` line at each); `the_everyday_folder_of_each_system_is_where_it_was` (Mac and Linux as before; on Windows `Nonlinear Data`, and never where the installer puts the program); `a_second_name_of_the_lock_is_refused`; `only_this_person_may_read_the_data_folder` (by `who_may`, of the folder and of a key, a database and a backup made in it later); `what_lies_beside_is_as_private` (each of these, made in a folder that everybody may read; "Nonlinear before …" too, in Task 3); `the_real_folder_is_refused_however_it_is_written` (other case, `/`, `..`, a junction, a short name such as `NONLIN~1`); `a_database_opens_at_any_path` (a space, `#`, `%`, `é`, a drive letter); `a_copy_gets_a_name_that_windows_takes` (`< > : " | ? *`, characters below 32, a dot or a space at the end, `CON`, `NUL.txt`, `COM1` to `COM9`, `COM¹`, `LPT…`, in any case; a name so long that the whole path would have more than 259 characters; all others stay); `a_program_is_found_with_and_without_its_ending`; `a_saved_file_is_the_old_or_the_new_one` (200 saves with a reader, and with hard stops).
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "wire, core: one place for folders, files and who may read them"`

### Task 3: Moves, swaps, room and sleep

**Files:** Create: `crates/core/src/swap.rs`, `crates/core/tests/swap.rs`, `crates/core/src/before_start_read_me_win.txt`. Modify: `crates/core/Cargo.toml` (`rustix` for Unix only), `crates/core/src/{go_back,backup_let_go,backups_along,room,clock,home,store,before_start,testing}.rs`, `crates/carry-kit/src/main.rs` (`sh -c`). Test: also `crates/core/tests/{go_back,store,before_start}.rs`, `crates/server/tests/read_me.rs`

**Interfaces. Produces** in `crates/win`: `move_to(from, to, over: bool)`, `replace_and_keep(file, new, old) -> Result<(), Replace>` with `Replace::{Missing, HalfDone, Failed(io::Error)}`, `free_space(folder) -> Option<u64>`, `awake() -> Duration`. In `core::swap`:

```rust
pub enum MoveError { Taken, Unsupported, Failed(io::Error) }
pub fn move_no_replace(from: &Path, to: &Path) -> Result<(), MoveError>;
pub fn exchange_files(one: &Path, other: &Path) -> io::Result<()>;
pub struct FolderSwap<'a> { pub data: &'a Path, pub copy: &'a Path, pub waiting: &'a Path, pub original: FileIdentity }
pub fn exchange_folders(plan: &FolderSwap<'_>) -> io::Result<()>;   // in one step on the Mac and Linux
pub fn finish_a_swap(data: &Path) -> Result<bool, CoreError>;       // first thing in `Home::open_resolved`, by the note or, without one, by what waits. Nothing to do there
```

**How:** `exchange_files` on Windows is `ReplaceFileW` with a name for what comes out, which then gets the place of the new one. Our own handle on the new file has to be closed first. It is several steps by its page: with `HalfDone` (1177) what came out goes back at once. `SystemClock::elapsed` takes `awake` from `crates/win` and the other from `Instant` on Windows, the other way round than on a Mac. SQLite's temporary folder there is `env::temp_dir()`. `desktop.ini` and `Thumbs.db` are passed by like `.DS_Store`. `testing::built` knows `.exe`, and `stand_in` gets a small Rust program in the place of a script. `AGENTS.md` names the second read-me beside the first.

- [ ] **Step 1: Write the failing tests:** `a_move_never_writes_over_anything`; `a_swap_cut_at_any_step_is_finished_or_taken_back` (before the note, after it, between the moves, after both; the copy damaged; the note from another folder; two data folders in one place); `a_start_never_makes_an_empty_folder_while_one_waits` (the disk laid out as a power cut could leave it: the note whole, half written, empty or gone, at each point of the two moves; two that wait; a link; somebody else's); `a_note_that_doesnt_fit_moves_nothing_from_elsewhere` (the number of the original or of the copy is another one; a path or `..` in a name; a junction under the copy's name; the copy exchanged for another whole data folder); `a_refused_move_is_tried_again_and_then_all_is_as_it_was` (a file held open for one second, and for longer); the two `stopped_hard_…` of `go_back.rs` with `GO_BACK_STOPS=300`; `a_second_start_waits_for_a_killed_one` (within the second of `lock_soon`); `sleep_shows_between_the_two_clocks` (with made-up ones; the real one in Task 10); `a_file_that_is_only_in_the_cloud_isnt_read`; `the_read_me_for_windows_is_true` (it does what the text says).
- [ ] **Step 2: Run, implement, run,** with all of `core`, `carrier` and `carry-kit` on three systems. **Commit.** `git commit -m "core: pass on Windows, and go back safely there"`

### Task 4: Programs, worktrees, settings of others

**Files:** Create: `crates/server/src/proc_group.rs`, `crates/server/tests/proc_group.rs`. Modify: `crates/server/Cargo.toml` (`nix`, `rustix` for Unix only), `crates/server/src/{lib,programs,gh,git,watch,work,removed,settings_file}.rs`, `crates/server/src/usage/tokens.rs`, `crates/server/examples/test_copy.rs`. Test: also `crates/server/tests/{removed,watch,program}.rs`

**Interfaces. Consumes:** `wire::system_paths`, `core::swap::exchange_files`. **Produces:** `win::is_local(path) -> io::Result<bool>`; in `server::proc_group`: `Tree::start(Command) -> io::Result<Tree>`, `Tree::has_ended(&mut self) -> bool`, `Tree::end(&mut self) -> Option<i32>`, and `Drop` ends it; `hear(out, err, most, patience, stop) -> Heard` (two threads on Windows); `home_by_account()`; `asked_to_stop()`; `lock_of_an_account(folder) -> io::Result<File>`; `read_exact_at(file, buf, offset)`.

**How:** `Tree` is `process-wrap`'s `JobObject` with `KillOnDrop`, and `CREATE_NO_WINDOW`, or a black window flashes at each check. A server in a console hears Ctrl-C, Ctrl-Break and the closed window, and has five seconds then. Shutting down is a hard stop for it, which it stands. `Rescan` from `notify` (changes were lost) counts as a change. A network drive is refused, also as `\\server\share`. `Seen::replace` stays as it is over the new `exchange_files`, so the hooks page works on Windows. Paths go to `git` as UTF-8 with `/`.

- [ ] **Step 1: Write the failing tests:** `ending_a_program_ends_what_it_started` (a grandchild that holds the output open; by `end`, by dropping, and when the server is killed); `gh_is_left_alone` (it is never ended on Windows, and no second one starts while it runs); `an_account_isnt_removed_while_somebody_signs_in`; `settings_that_their_program_changed_meanwhile_are_kept` (all of `settings_file_tests.rs` on Windows, and a cut between the steps of `ReplaceFileW`); `a_worktree_on_a_network_drive_isnt_watched`; `lost_changes_count_as_a_change`; `a_file_that_grows_is_read_from_where_it_ended` (`seek_read` moves the place in the file, `read_at` doesn't); no window opens.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: start, watch and end programs on Windows"`

### Task 5: Keys, the mark on downloads, names of copies

**Files:** Modify: `crates/server/Cargo.toml`, `crates/server/src/{safe,safe_tests,downloaded,copies,keyring}.rs`, and where the server makes Linear's `Keys` by then. Test: also `crates/server/tests/{copies,server}.rs`

**Interfaces. Produces:** `struct Windows` beside `struct Mac` in `safe.rs`, chosen only by `safe_for`. The turn, the ten seconds and `Silent` stay as they are. `NoSafe::TooLong` is new. `mark_as_downloaded(file: &File, path: &Path)`. The key for Linear goes there too, because 1c's Task 4 gives `crates/linear` its `Keys` over `Safe`: there is one way to the vault, with its look at the home and its ten seconds.

**How:** `at_home` asks `home_of_the_account`. The words of `NoSafe` name Credential Manager on Windows. The mark is the text `[ZoneTransfer]` and `ZoneId=3` in `<file>:Zone.Identifier`, written while the file still has its unfinished name. In the database an attachment keeps the name that it was given.

- [ ] **Step 1: Write the failing tests:** `another_home_keeps_keys_in_memory`; `what_windows_says_becomes_a_sentence` (none there, no session, too long, any other number; and no byte of the key in it); `a_key_stays_on_this_pc` (`persistence` is `local`); `the_real_vault` (ignored, only the owner runs it); `a_copy_has_the_mark` (and keeps it after it got its name); `a_name_that_windows_forbids_opens_all_the_same` (`report:final.txt`, `CON.txt`, `a?b.png`, `notes.`); `a_copy_that_nobody_changed_is_taken_away` (it can only be read).
- [ ] **Step 2: Run, implement, run,** with all of `server` and `linear`. **Commit.** `git commit -m "server: keep keys in Windows' vault, and mark what comes from elsewhere"`

### Task 6: `non`, hooks and the proofs. The first try

**Files:** Create: `crates/non/src/os.rs`, `crates/non/tests/windows.rs`. Modify: `crates/{non,proof}/Cargo.toml`, `crates/non/src/{run,follow,from_where,once,output,save,hooks,args}.rs`, `crates/wire/src/{hooks,shell}.rs`, `crates/server/src/hooks.rs`, `try.yml`. Test: also `crates/non/tests/{run,hook,mcp,attaching}.rs`, `crates/proof/tests/{claims_race,crash,restore}.rs`

**Interfaces. Produces:** in `crates/win`: `Watched::find(pid) -> Option<Watched>`, `Watched::has_ended_within(Duration) -> bool`, `tie(child: &Child) -> io::Result<Tie>` (ends the child with us, and lets its own children go), `path_of(file) -> io::Result<PathBuf>`, `stdout_to_stderr() -> io::Result<File>`, `leave_ctrl_c_to_the_program()`. In `non::os`: `run(Command, …) -> u8`, `start_apart(…)`, `path_of_open_file`, `for_a_protocol`. In `wire::hooks`: `hook_entry(program, non, home) -> Value` beside `hook_command`, and `is_ours(program, entry: &Value) -> bool`. `non hook` takes `--home`.

**How:** The companion starts with `DETACHED_PROCESS` and `CREATE_NEW_PROCESS_GROUP`, and with the temporary folder as its own. It holds a handle to the program, so another one with the same number is never taken for it. **A word for a shell** has to mean the same in Git Bash and in PowerShell, because Claude Code has both. In single quotes it does, until there is a `'` in it, or a `’`, which PowerShell takes for one: each shell has its own way for that. So `for_a_shell` on Windows puts such a word into double quotes. Those mean the same in both, unless there is also a `$`, a backquote, any double quote, a `!`, a `\\` or a `\` at the end. Then `non` prints the line once for each shell, with its name. `commandWindows` is written for the one shell that Task 1 found.

- [ ] **Step 1: Write the failing tests:** `non_run_gives_back_the_programs_own_code` (paid keys taken out; Ctrl-C reaches the program and not `non`); `the_companion_hears_the_end` (within 2 seconds, also after a hard one, and after `non.exe` itself was ended); `what_the_program_started_lives_on`; `nothing_from_the_data_folder_goes_out` (by a junction, by `\\?\`, by a short name; `\\.\pipe\…` and `CON` are refused and never waited for); `only_the_protocol_is_on_the_output`; `a_hook_starts_without_a_shell` (a path with a space and one with `'`; exit code 0 with the server gone); `both_shells_read_the_word_that_was_meant` (through the real ones and back: `O'Neil`, `O’Neil`, a space, `$x`, a backquote, `\\server\a`, `C:\a b\`); `only_our_own_entries_are_taken_out` (both forms); `of_many_who_claim_an_issue_at_once_one_gets_it` with 200 real programs.
- [ ] **Step 2: Run, implement, run** `cargo test --workspace --exclude nonlinear-app --locked` on three systems. **Commit.** `git commit -m "non, proof: work and prove it on Windows"`
- [ ] **Step 3 (owner), after Task 7:** the file from `windows-pack`, a folder for tests, and the board in Edge for about an hour: claim, answer, back up, go back. An agent on that PC claims an issue with `non.exe`.

### Task 7: Keys and words

**Files:** Create: `web/src/platform.ts`, `web/tests/windows-keys.spec.ts`, `crates/wire/src/system_words.rs`. Modify: `web/src/{given,keys}.ts`, the 21 files with `metaKey` (`git grep -l metaKey web/src`) and those with Mac words, `web/src/theme/fonts.ts`, `web/playwright.config.ts`, and the sentences in `crates/{core,server,linear}/src/` (about 85 lines). Test: also `web/src/keys.test.ts`, `web/tests/{look,texts,ways}.spec.ts`

**Interfaces. Produces:** `type Platform = 'mac' | 'windows' | 'linux'`; `currentPlatform()`; `isMod(event)`, `isOtherButton(event)`, `isBackOrForward(event)` and `takenOnWindows` in `keys.ts`; `readKey`, `isKeyFor`, `capsFor` and `capsOfLine` take a platform, by itself the current one. `wire::system_words`: `COMPUTER` ("this Mac", "this PC", "this computer"), `FILES` ("File Explorer"), `TRASH` ("the Recycle Bin"), `VAULT`, `TERMINAL`, `SETTINGS`, one set for each system.

**How:** The value `mac` for the font in `look.rs` stays in the database; what is shown is "Your PC's own font".

- [ ] **Step 1: Write the failing tests:** `ctrl_does_on_windows_what_command_does_on_a_mac` (and ⌘ does nothing there; the caps say `Ctrl` `K`; none of ours is in `takenOnWindows` but the keys of Tabs, and those only in the app; `Ctrl` with F, S and P does what our screen there does); `alt_and_an_arrow_go_back_and_forward`, also from a card; `shift_alt_and_an_arrow_move_a_card`, and on a Mac ⌥ and an arrow still does; `ctrl_and_a_press_chooses_and_opens_no_menu`; `altgr_is_no_key_of_ours`; `no_screen_knows_a_key_by_itself` (a search over `web/src/`); each screen in the three `looks` with `expectWellMade`, as Windows, in Chromium; `no_sentence_for_windows_names_a_mac` (all sentences of the server and the page, as Windows), and as the Mac not one of them has changed.
- [ ] **Step 2: Run, implement, run,** `ways.spec` too. **Commit.** `git commit -m "web, core, server: the keys and words of Windows"`

### Task 8: Every test on Windows

**Files:** Modify: `.github/workflows/{ci,try}.yml`, `scripts/{rust-part,check-addresses,test-guards}.sh`

- [ ] **Step 1: Write the failing checks:** `rust-part.sh --check` knows the jobs for Windows; an `.exe` with an address that isn't listed fails, and a program is found with `.exe` and without.
- [ ] **Step 2: Implement.** The scripts stay in Bash: a step with `shell: bash` runs in the one that comes with Git for Windows. **Push a `try/` branch:** all is green and within its time. If a pull request waits longer than today for its last job, `look-windows` moves to `main`. **Commit.** `git commit -m "ci: run the Rust tests on Windows, too"`

### Task 9: The app

**Files:** Create: `crates/app/src/platform/{mod,win}.rs`, `crates/app/src/{win_notices,win_path}.rs`, `crates/app/src/sign_in/{claude,codex,antigravity,github}.ps1`, `crates/app/icons/icon.ico`, `scripts/build-windows.sh`. Move: `crates/app/src/mac.rs` to `platform/mac.rs`. Modify: `crates/app/{Cargo.toml,build.rs,whole.rs,tauri.conf.json}`, `crates/app/src/{app,bundle,desk,given,leaving,link,login,menu,note,notices,outside,problem,reasons,saved,trial,turn,windows}.rs`, `scripts/{make-icons.py,test-app-builds.sh}`, `docs/addresses.txt`, `AGENTS.md`, `ci.yml`. Test: `crates/app/tests/{rules,whole,tries}.rs`

**What stays the Mac's:** `listen/`, the small Swift program that writes down what is said in a recording (9h, Task 34). On Windows that setting isn't there, and words that were written down on a Mac can be read. A fenced worker of an add-on (stage 14, Task 6) needs WebAssembly here.

**Interfaces. Produces:** `platform` with the fifteen public functions of today's `mac.rs`, by the same names; `win_notices::Toasts: Center`; `win_path::{look, add, take_out}` with `Link` as `link.rs` has it; `key_script` gives `givenPlatform` too.

**How, for each part:**

| Part | On Windows |
|---|---|
| Where our own pages are | `http://tauri.localhost/` instead of `tauri://localhost/`: `OWN` in `windows.rs` |
| The walls | `WebResourceRequested` on everything, with the filter that also hears frames. Two hosts go through, compared whole: `127.0.0.1` for the board, and `tauri.localhost` for our own pages, which Tauri answers itself. All else gets a no. Names: what Task 1 showed. The bridge: `IsWebMessageEnabled` and `AreHostObjectsAllowed` off in every web view that shows the board, before our page loads. The pane is a web view of its own and the only one where the first stays on, because it speaks with the app by it. What may be framed is the list `FRAMES` of `pages.rs`, as on the Mac. WebRTC has two walls, as on the Mac: our script in every frame, and one outside of the page: `force-webrtc-ip-handling-policy=disable_non_proxied_udp`, with the proxy that leads nowhere. Flags may go at any time, so a try holds each one, and the log says if one is missing |
| A hidden window | `background_throttling` does nothing there. What Task 1 showed. Own flags have to repeat the three that Tauri sets |
| Leaving | The X asks the page, as on the Mac, and the app stays in the tray. At shutdown Windows asks with `WM_QUERYENDSESSION`, which Tauri doesn't pass on. So the app listens itself, and says no while something isn't saved, and why. After five seconds Windows shows that to the owner, who can shut down anyway |
| Notices | WinRT by the `windows` crate, with our identifier. The installer makes the entry in the Start menu that they need. They are taken away again by their name |
| Waiting on you | A small picture with the number on the taskbar (`set_overlay_icon`), and words at the tray's icon |
| Recycle Bin | `IFileOperation` with `FOFX_RECYCLEONDELETE`, and as Task 1 showed |
| Region, clock, last key | `GetUserDefaultGeoName`, `GetTimeFormatEx`, `GetLastInputInfo` (its count begins anew after 49.7 days) |
| Questions | `rfd` with `common-controls-v6`, or its buttons can't have our words |
| Start at sign-in | Tauri's plugin. It goes by the name alone, so `login.rs` also looks whether the entry leads to this program |
| Two starts | Tauri's plugin holds them apart by the identifier. `turn.rs` uses `env::temp_dir()`, and opens its file for reading, too |
| Sign-in of an AI program | A PowerShell window, started with `-NoProfile -ExecutionPolicy Bypass -File`, because Windows runs no script by itself. The account's folder is in its environment, so no path stands in the script. It holds `<name>.lock` until it ends |
| `non` | Lies beside the program. With a yes that folder is added to the owner's own `PATH`, and open programs are told. No `.cmd`: Claude Code can't start one |
| Installer | NSIS, for this person alone, in `%LOCALAPPDATA%\Nonlinear`. No `.msi` |

`icon.ico` comes from `cargo tauri icon`, which `make-icons.py` calls. `whole.rs` asks for `non-x86_64-pc-windows-msvc.exe`. The build looks for `C:\Users\` in what it made.

- [ ] **Step 1: Write the failing tests:** `rules.rs` on three systems (`windows_are_made_in_one_place_and_each_has_what_it_needs`, `no_page_can_call_the_app`, and `only_three_files_talk_to_the_mac_itself` with its twin for Windows); every try that the job `page` names, in WebView2, and of those `a_page_cant_call_another_computer` (WebRTC) twice more, without our script and without the flag; `our_own_pages_open_behind_the_wall` (and `tauri.localhost.example.org` gets a no); `a_file_that_would_run_is_not_opened` (`Desk::open_file` refuses Windows' own endings as it does the Mac's: `.bat`, `.cmd`, `.com`, `.exe`, `.hta`, `.js`, `.lnk`, `.msi`, `.ps1`, `.reg`, `.scr`, `.vbs`, `.wsf`, in capitals and with a dot or a space behind them, and whatever else Windows names as runnable); `a_hidden_window_goes_on`; `ten_windows_each_hear_a_change`; `uninstalling_leaves_the_data` (also with "Delete the application data" ticked, and after an update); `an_app_without_non_isnt_built`; `the_path_gets_one_entry_and_loses_only_ours` (on a made-up registry key); `each_reason_for_windows_has_steps_for_file_explorer`; `a_folder_that_cant_be_recycled_stays`.
- [ ] **Step 2: Run, implement, run,** the tries on GitHub and on the PC. **Commit** in at least four steps: the move of `mac.rs` alone, the window and its walls, what surrounds it, the installer. `git commit -m "app: the window on Windows"`

### Task 10: Prove it, attack it, use it

**Files:** Create: `docs/security/windows.md`, `docs/notes/windows-results.md`

- [ ] **Step 1: The long proofs on Windows:** `HARD_STOPS=500 CHANCE=2` for `cut_off every_start`, `GO_BACK_STOPS=300` for `go_back`, the ignored ones of `nonlinear-proof`, and once more on the PC with its scanner on.
- [ ] **Step 2: The attack,** by a fresh agent on a test copy: as a second person on the same PC, read the key, the database or anything beside the data folder; get the window's key out by `fetch`, a socket, `preconnect`, a name, WebRTC or the bridge; write outside a folder by `CON`, `C:foo`, `name:stream` or a junction; leave something running after a check; forge the note of a swap, so that the next start puts a wrong folder in place. Each finding: a failing test, the mend, the same attack again.
- [ ] **Step 3 (owner): On the PC, about two hours.** Ticked once seen.
  - [ ] **First start:** download it. "Windows protected your PC", "More info", "Run anyway". Then one window.
  - [ ] **Window and tray:** make an issue, press X, start it again from the Start menu: the same window, and no second one. Quit in the tray, start it, the issue is there.
  - [ ] **Keys:** `Ctrl+K`, `Ctrl+Z`, `Ctrl+Enter`, `Ctrl+F`, `Alt+←`, `Shift+Alt+←` on a card, `Ctrl` and a press on a row and on a link.
  - [ ] **Files:** attach a PDF and a `.bat`. The PDF opens. The `.bat` doesn't: "This file would run a program, so Nonlinear doesn't open it", with "Show in File Explorer". Save both (not into Nonlinear's own folder).
  - [ ] **Going back:** back up, change something, go back. "Nonlinear before …" lies beside the data folder.
  - [ ] **AI programs:** let agents find `non`, add the hooks, start one with `non run`. Sign in to a second account and remove it: its folder is in the Recycle Bin.
  - [ ] **The vault:** a key for tests still works after a restart, stands in Credential Manager, and goes when you take it away.
  - [ ] **Sleep:** three minutes with an open claim, which is still there.
  - [ ] **Notices:** one comes while Nonlinear is behind something else, and a press leads there.
  - [ ] **Sign-in and shutdown:** sign out and in: it is in the tray, without a window. Shut down with something half written: Windows waits and says why.
  - [ ] **Without a mouse, and with Narrator:** list, issue, settings.
  - [ ] **Remove it:** your data is still there.
- [ ] **The guide:** its articles show the keys of Windows by themselves, because they take them from `keys.ts` ([the guide](2026-12-29-the-guide.md)). A helper who hasn't seen the code does what five of them say on the PC, and the line `guide` of `keys.ts` names the key that opens the guide there.
- [ ] **Step 4: Commit:** `git commit -m "docs: record what the Windows PC showed"`

---

## What this plan leaves for later

- **PCs with ARM.** Until somebody has one it says "Not tried yet".
- **Agents inside WSL,** the Linux in Windows.
- **The Microsoft Store,** and a signature. Decision 1.
- **A server as a service of Windows.**

## Looked up on 2026-12-29

Official pages, or the published source of the version in our `Cargo.lock`. `L/` is `learn.microsoft.com/en-us/`, `W/` is `learn.microsoft.com/en-us/windows/win32/`. **No** means that the first version of this plan had it otherwise.

| Fact | | Where |
|---|---|---|
| Smart App Control can be turned on again without a reset. No exception for one app | **No** | `support.microsoft.com`, "Smart App Control Frequently Asked Questions" |
| It checks every program, also one built on the PC. Without a signature: "Run anyway" | **No**; yes | `L/windows/apps/package-and-deploy/smartscreen-reputation`, `v2.tauri.app/distribute/sign/windows` |
| Signed programs are warned of at first, too, with any certificate | **No** | `L/windows/apps/package-and-deploy/code-signing-options` |
| The prices. Artifact Signing: single persons only in the USA and Canada | Yes | the same, `L/azure/artifact-signing/faq` |
| The Store has no fee for a new account, and signs only MSIX | **No** | `L/windows/apps/publish/partner-center/open-a-developer-account` |
| Tauri makes only `.exe` and `.msi` | **No** | `v2.tauri.app/distribute/microsoft-store` |
| SignPath Foundation: its conditions; it is the publisher | Yes | `signpath.org/terms` |
| Windows 10 ended on 2025-10-14; Edge and WebView2 go on until at least October 2028 | Yes | `L/lifecycle/products/windows-10-home-and-pro`, `L/deployedge/microsoft-edge-supported-operating-systems` |
| GitHub: free for public projects; 4 processors, 16 GB, 14 GB; 20 jobs at once; as administrator | Yes | `docs.github.com`, GitHub-hosted runners, Actions limits |
| Its virus scanner is off | **No** | `github.com/actions/runner-images`, `Configure-WindowsDefender.ps1` |
| Edge, Git's Bash and Python are there. Whether a window opens | Yes; not said | the same, `Windows2025-VS2026-Readme.md` |
| A file open only for `append` can't be locked | **No** | `doc.rust-lang.org`, `File::try_lock` |
| A lock shuts the bytes to others, and goes some time after a hard end | Yes | `W/api/fileapi/nf-fileapi-lockfileex` |
| `forbid` can't be taken back by `allow` | **No** | `doc.rust-lang.org/rustc/lints/levels` |
| `file_index` isn't in stable Rust; its way to start a `.cmd` may go | Yes; new | the source of Rust 1.101.0 (`process.rs`) |
| 64-bit file numbers may repeat on ReFS | Yes | `W/api/fileapi/ns-fileapi-by_handle_file_information` |
| `canonicalize` gives `\\?\…`; `seek_read` moves the place in the file | New; yes | `doc.rust-lang.org`, `fs::canonicalize`, `FileExt` |
| A folder with an open file in it can't be moved | Yes | `L/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information` |
| Nothing there exchanges two; transactions may go | Yes | the same; `W/fileio/deprecation-of-txf` |
| `MOVEFILE_WRITE_THROUGH` comes back once it is on the disk | New | `W/api/winbase/nf-winbase-movefileexw` |
| `ReplaceFileW` keeps what was there under a name, so hooks can be written | **No** | `W/api/winbase/nf-winbase-replacefilew` |
| NTFS mends its names by a log. Syncing a folder | Yes; not said | `L/windows-server/storage/file-server/ntfs-overview`, `W/api/fileapi/nf-fileapi-flushfilebuffers` |
| An access list can be shut against what is above, be inherited below, and be there from the first moment | Yes | `W/secauthz/security-information`, `W/secauthz/ace-inheritance-rules`, `W/api/fileapi/nf-fileapi-createdirectoryw` |
| Names that Windows forbids, `COM¹` too; 260 characters for a path | Yes | `W/fileio/naming-a-file`, `/maximum-file-path-limitation` |
| SQLite: `/C:/`; no network share in an address; the temporary folder; no WAL over a network | Yes | `sqlite.org/uri.html`, `/tempfiles.html`, `/wal.html` |
| SQLite's files can't be moved while they are open | New | the source of SQLite 3.54.1 (`winOpen`) |
| `Instant` counts sleep; the unbiased time doesn't | New | `W/sysinfo/acquiring-high-resolution-time-stamps`, `W/api/realtimeapiset/nf-realtimeapiset-queryunbiasedinterrupttime` |
| Files that are only in the cloud have a mark | Yes | `W/fileio/file-attribute-constants` |
| 2,560 bytes for one key. The package lets keys travel by itself | Yes; new | `W/api/wincred/ns-wincred-credentialw`, `docs.rs/windows-native-keyring-store/1.1.0` |
| `ZoneId=3` in `Zone.Identifier` | Yes | `L/openspecs/windows_protocols/ms-fscc`, "Zone.Identifier Stream Name" |
| Jobs in jobs, ending with the last handle, children that may leave | Yes | `W/procthread/nested-jobs`, `W/api/winnt/ns-winnt-jobobject_basic_limit_information` |
| `CREATE_NO_WINDOW` counts for nothing beside `DETACHED_PROCESS` | **No** | `W/procthread/process-creation-flags` |
| A gentle signal reaches only the same console; shutting down is told only to services | **No** | `L/windows/console/generateconsolectrlevent`, `/handlerroutine` |
| `GetDiskFreeSpaceExW`, `GetDriveTypeW`, `GetFinalPathNameByHandleW`, `GetUserProfileDirectoryW`, `GetUserDefaultGeoName`, `GetTimeFormatEx`, `GetLastInputInfo` do what the tasks say | Yes | their pages under `W/api/` |
| PowerShell: `''` in single quotes, and `‘ ’ “ ”` count as quotes. Bash: no `'` in single quotes | New | `L/powershell/module/microsoft.powershell.core/about/about_quoting_rules`, `gnu.org/software/bash/manual`, "Single Quotes" |
| Lost changes are told | Yes | `W/api/winbase/nf-winbase-readdirectorychangesw`, the source of `notify` 9.0.1 |
| Claude Code: `args` starts without a shell; `Bash` and `PowerShell`; `%USERPROFILE%\.claude` | **No** | `code.claude.com/docs/en/hooks`, `/settings` |
| Codex: `%USERPROFILE%\.codex\hooks.json`, `commandWindows`, `Bash`. The shell: not said | Yes; not said | `learn.chatgpt.com/docs/hooks` |
| `background_throttling` isn't there on Windows | **No** | `docs.rs/tauri/2.13.1` |
| `browser_accelerator_keys`, `set_overlay_icon`; no title at the tray; `http://tauri.localhost` | Yes | the same |
| `Ctrl+K` and `Alt+←` are Edge's. May a page take them | Yes; not said | `support.microsoft.com`, "Keyboard shortcuts in Microsoft Edge" |
| `IsWebMessageEnabled` counts from the next page on; which keys of the browser go off | Yes | `L/microsoft-edge/webview2/reference/win32/icorewebview2settings`, `…settings3` |
| Flags aren't for finished apps. Those for a proxy are on the list, one for names or WebRTC isn't | New | `L/microsoft-edge/webview2/concepts/webview-features-flags`. The one for WebRTC: Chromium's `content_switches.cc` |
| Our script runs at each navigation of a page or a frame. In a frame just made | Yes; not said | `L/microsoft-edge/webview2/reference/win32/icorewebview2` |
| Tauri doesn't pass on `WM_QUERYENDSESSION`; Windows waits five seconds | **No** | the source of `tao` 0.38.0; `W/shutdown/wm-queryendsession` |
| Tauri's installer puts the program into `%LOCALAPPDATA%\Nonlinear`, and can clear `%LOCALAPPDATA%\<identifier>` | **No** | the source of `tauri-bundler` 2.11.1 (`installer.nsi`) |
| It makes the entry that notices need; the Recycle Bin has a flag | Yes | the same; `W/shell/enable-desktop-toast-with-appusermodelid`, `W/api/shobjidl_core/nf-shobjidl_core-ifileoperation-setoperationflags` |
| PowerShell runs no script on a Windows PC by itself | New | `L/powershell/module/microsoft.powershell.core/about/about_execution_policies` |
| Autostart goes by the app's name, a single start by the identifier; `rfd` needs its feature; Tauri's own flags | Yes; new | the sources of `auto-launch` 0.6.1, `tauri-plugin-single-instance` 2.5.5, `rfd` 0.18.0, `wry` 0.58.2 |
| `WM_SETTINGCHANGE` tells open programs of a new `PATH` | Yes | `W/procthread/environment-variables` |
| `userAgentData.platform` and `field-sizing` in Edge | Yes | `L/microsoft-edge/web-platform/how-to-detect-win11`, `developer.chrome.com/docs/css-ui/css-field-sizing` |
| "Do not disturb" sends notices to the center | Yes | `support.microsoft.com`, "Notifications and Do Not Disturb in Windows" |
| Licenses and versions of the packages. `trash` has nobody who looks after it, so it isn't used | Yes | `crates.io` |

**Found nowhere,** so in Task 1: what a virus scanner does to a move, exFAT, the lines of ten InPrivate windows, half asleep.
