# Stage 15: a Windows version. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner runs the same Nonlinear on a Windows PC, starting with the core, server and `non` in a browser and ending with a native Windows desktop app, at zero cost.

**Architecture:** Every operating-system difference moves behind six small boundary modules (`paths`, `swap`, `proc_group`, `safe`, `downloaded`, and `non::os`), so the rest of the core, server and `non` knows nothing about macOS, Linux or Windows. The web pages read their platform once and map every keyboard shortcut from one list in `web/src/keys.ts`. The desktop shell in `crates/app` splits its macOS Objective-C layer from a new Windows layer built on Tauri 2 and Edge's WebView2 engine.

**Tech Stack:** Rust 1.101.0, Tauri 2.13, `rusqlite` 0.43, `notify` 9.0, `rfd` 0.18, React 19.3.1, React Aria 3.54.0, Playwright 1.66.1. New, only on Windows: `windows-sys` (for Win32 file security, Job Objects, Credential Manager, handles and locale) and `windows` (for WinRT toast notifications in `crates/app` only), pinned with exact versions and checked against `deny.toml` (look up: current exact versions and MIT/Apache-2.0 licenses of `windows-sys` and `windows` on crates.io when Task 2 begins).

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, parts 2.1 and 2.13 ("15. A Windows version"). Builds on [Where it runs](2026-12-27-where-it-runs.md), Task 13 (the core on Linux, already running on GitHub's Linux computers since 2026-12-28) and [Stage 13](2026-12-27-stage-13-for-everybody.md) (settings table and releases).

**In plain words, for the owner:** Nonlinear works on your Windows PC the same way it works on your Mac. First, the engine, the command `non`, and your AI agents work on Windows while you open the board in Microsoft Edge. Then the keyboard shortcuts switch cleanly to `Ctrl` and `Alt`, and the wording fits Windows. Last comes the full Windows app with its own window, taskbar tray icon, Windows notifications, Recycle Bin support, and start at sign-in. The first version costs nothing to build or run.

## What the owner gets

- **First usable milestone (after Task 6):** `nonlinear-server` and `non.exe` run natively on Windows. Agents claim issues safely, worktrees are watched for file changes, backups and safe restores work, outside keys stay in Windows Credential Manager, and you use the full board in Microsoft Edge.
- **Windows pages and shortcuts (after Task 7):** Every shortcut uses `Ctrl` in place of `⌘` and `Alt+←` / `Alt+→` for back and forward, shown on every button and in the shortcut list. Labels say "this PC", "File Explorer", "Recycle Bin", and "System font" instead of Mac words.
- **Full Windows desktop app (after Task 9):** One app icon in the Windows system tray, native Windows notifications, File Explorer reveal, Recycle Bin for removed account folders, Mark of the Web on downloaded attachments, start at Windows sign-in, and an unsigned Windows installer built for free on GitHub.

**It works when:**

1. Two hundred `non.exe` processes claim one issue at once on Windows: one wins and 199 exit 2 naming the winner.
2. Going back to a backup is stopped hard 300 times on Windows and never leaves a missing data folder, an empty database, or deleted work.
3. Private data folders and key files on Windows allow access only to the signed-in Windows user, and outside keys live in Windows Credential Manager, never in files or backups.
4. Stopping an agent check or `non run` ends the program and every child process it started.
5. Every shortcut works in Edge and in the Windows app without clashing with Windows or Edge, and no text or key cap is clipped at 960 by 640 in Lexend.
6. The Windows desktop app passes the page-isolation tries so no script inside a window can call another computer or reach the app directly.
7. The owner ticks every item on the manual checklist on a real Windows PC.

## The words

- **WebView2:** The built-in Windows browser view, based on Microsoft Edge (Chromium), that Tauri uses to draw windows on Windows instead of Apple's WebKit (look up: WebView2 runtime availability on Windows 10 and Windows 11).
- **NTFS:** The everyday disk format on Windows computers, which supports file access lists, hidden file tags, and safe file journals (look up: NTFS prevalence vs FAT32 and exFAT on Windows 10 and Windows 11).
- **Win32 and WinRT:** The two sets of built-in Windows system calls programs use to talk to Windows, one older (for files, locks, and processes) and one newer (for notifications) (look up: Win32 and WinRT desktop app support on Windows 10 and Windows 11).
- **Windows Credential Manager:** The built-in Windows vault for saving passwords and API keys per user account, taking the place of the Mac's Keychain (look up: `CredReadW` and `CredWriteW` generic credentials).
- **SID (account number):** A unique number Windows gives each local user account so access lists know who owns a file (look up: `GetTokenInformation` with `TokenUser` for the current user SID).
- **DACL (access list):** A Windows file's own list of which user accounts may read or change it. On Windows, Unix numbers like `0o600` do not exist, so a DACL is what keeps other users on the same PC out of your keys (look up: `SetNamedSecurityInfoW` and `PROTECTED_DACL_SECURITY_INFORMATION`).
- **Job Object:** A Windows container for processes. Putting a started program into a Job Object lets Windows end that program and every helper program it started in one call (look up: `CreateJobObjectW` and `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`).
- **Mark of the Web (`Zone.Identifier`):** A small hidden tag attached to a downloaded file on Windows NTFS disks so Windows warns you before running a file that came from outside, taking the place of the Mac's quarantine mark (look up: NTFS alternate data stream `:Zone.Identifier` with `ZoneId=3`).
- **IPC (page-to-app bridge):** The built-in message line (`window.chrome.webview` in WebView2) that lets a web page talk straight to the desktop app; Nonlinear switches it off so a page can only talk to the local server (look up: WebView2 `IsWebMessageEnabled` and Tauri 2.13 IPC bridge disablement).
- **SmartScreen and Smart App Control:** Two Windows safety gates for apps downloaded from the internet. SmartScreen shows a warning screen with a "Run anyway" choice for unsigned apps; Smart App Control blocks unsigned apps outright when turned on (look up: Windows 11 SmartScreen and Smart App Control behavior).
- **NSIS and MSIX:** Two Windows installer formats. NSIS builds an ordinary `.exe` setup program, while MSIX builds a packaged Windows app used by the Microsoft Store (look up: Tauri 2.13 NSIS and MSIX bundler support).
- **PATHEXT:** A Windows setting listing file endings such as `.exe`, `.cmd`, and `.bat` that Windows tries when you type a program name without its ending (look up: standard Windows `PATHEXT` resolution).
- **Journaled swap:** Moving two folders into each other's place through three named steps written to a small note file outside both folders, so a power cut in the middle can finish or undo cleanly without losing either folder.

## What was decided, and why

### What is Mac-only or Unix-only today

Every file under `crates/`, `scripts/`, and `web/` was audited directly on 2026-12-29.

**How the count was made.** First, a mechanical scan read every non-comment line across all 484 `.rs` files in `crates/` for `std::os::unix`/`macos`/`linux`/`fd`, `nix`/`libc`/`rustix`, `cfg(target_os`/`unix`/`windows`, `objc2`/`block2`/`security_framework`/`apple_native_keyring`/`plist`, `tokio::signal::unix`, Unix extension traits (`PermissionsExt`, `OpenOptionsExt`, `DirBuilderExt`, `MetadataExt`, `FileExt`, `OsStrExt`, `CommandExt`), POSIX process/signal/rename calls (`process_group`, `setsid`, `kill_process_group`, `renameat_with`, `F_GETPATH`, `pidfd_open`), Mac tools and paths (`sandbox-exec`, `osascript`, `Library/Application Support`, `LaunchAgents`, `com.apple.quarantine`, `AppTranslocation`, `MACOSX_DEPLOYMENT_TARGET`), `File::open` on folders for `sync_all`, Unix shell script headers (`/bin/sh`), `stand_in`, `2>/dev/null || true`, `HOME`, `.DS_Store`, `._`, `.current_dir("/")`, and `.exec()`. Second, hand reading found 11 more source files with Windows-incompatible behavior that uses only standard library calls (locking a folder in `removed.rs`, POSIX quoting in `shell.rs`, Unix hook paths in `hooks.rs`, 504-byte Unix path budget in `sizes.rs`, `tauri://localhost/` in `windows.rs`, macOS menu bar and templated tray icon in `menu.rs`, Mac recovery text in `reasons.rs` and `problem.rs`, `binaries/non-{target}` without `.exe` in `whole.rs`, `Places::of_this_mac` in `given.rs`, and `font/mode = "mac"` in `look.rs`).

**Real numbers vs. the design's estimate.** The design said "about one file in five" on 2026-12-28. The exact count on 2026-12-29:

- **All Rust files (`crates/`):** **159 of 484 files (32.9%, about one file in three)** (148 by mechanical scan, plus 11 by hand reading).
- **Production Rust source outside `crates/app`:** **47 of 233 files (20.2%, still one file in five)**. The design's rough estimate matches the non-app engine closely.
- **Production Rust source inside `crates/app`:** **19 of 30 files (63.3%)**.
- **Rust test files:** **93 of 221 files (42.1%)** (79 of 196 non-app tests, 14 of 25 app tests), mostly due to `PermissionsExt`, `symlink`, `stand_in` shell scripts, and `/bin/kill`.
- **Non-Rust files in `crates/`:** 4 sign-in shell scripts (`crates/app/src/sign_in/*.sh`), `crates/core/src/before_start_read_me.txt`, `crates/app/tauri.conf.json`, and 5 `Cargo.toml` files with unconditional Unix/Mac crates (`core`, `server`, `non`, `proof`, `app`).
- **Scripts (`scripts/`):** **9 of 9 scripts** (8 Bash `.sh` scripts; `scripts/make-icons.py` calls Apple's `iconutil` and `actool`).
- **Web pages (`web/src/`, 331 production non-wire files):** **21 files (39 lines)** check `metaKey`, **16 files (25 lines)** write `⌘`/`⌥`/`⇧`/`⌃`, **14 files (31 lines)** inspect `ctrlKey` (2 of which treat `Ctrl+click` as a Mac context menu), **7 CSS files (16 lines)** use `-webkit-` or `field-sizing: content`, **23 files (50 lines)** contain Mac-only UI wording, and **0 files** hardcode Mac font families (`fonts.css` already uses bundled web fonts plus `system-ui, sans-serif`).

**Everything Mac-only or Unix-only, grouped by job:**

| Job (what it does for a person) | Where it is (files, lines, places) | What Windows has for it (look up: verify each Windows API below before starting its task) | How hard | If missing at first |
|---|---|---|---|---|
| **Data, account, and temp folder paths** (keeps everyday data, AI account folders, and SQLite temp files in the right system folders; enforces path length) | 7 source files, 12 places: `crates/wire/src/server_file.rs` (L34-68), `crates/core/src/home.rs` (L12, L303), `crates/core/src/room.rs` (L114-122), `crates/core/src/sizes.rs` (L45-64), `crates/server/src/programs.rs` (L114-135, L709), `crates/server/src/program.rs` (L130), `crates/app/src/given.rs` (L121, L139) | `%LOCALAPPDATA%\Nonlinear`, `%LOCALAPPDATA%\Nonlinear Accounts`, `SHGetKnownFolderPath(FOLDERID_Profile)`, `GetTempPathW`, `longPathAware` app manifest and `\\?\` paths above 260 UTF-16 units (look up: exact `SHGetKnownFolderPath` GUID, SQLite Windows `MAX_PATHNAME` with and without `longPathAware`) | small | Cannot open the everyday folder or find real account profile without `NONLINEAR_HOME` |
| **File identity and same-disk checks** (tells whether a database, log, lock, backup, or watched folder was moved, swapped, or hard-linked) | 12 source files, 20 places: `crates/wire/src/server_file.rs` (L9, L88-122), `crates/core/src/home.rs` (L7, L201-244, L390-416, L502-509), `crates/core/src/backup_known.rs` (L5, L129), `crates/core/src/backup_let_go.rs` (L22, L482), `crates/core/src/backup_needs.rs` (L14, L200-206), `crates/core/src/backup_opened.rs` (L11, L56-61), `crates/core/src/before_start.rs` (L8, L475), `crates/core/src/go_back.rs` (L1268-1280), `crates/core/src/room.rs` (L10, L61), `crates/non/src/from_where.rs` (L11, L160), `crates/server/src/copies.rs` (L15, L388-397), `crates/server/src/watch.rs` (L13, L1141), `crates/server/src/usage/tokens.rs` (L14, L206) | `GetFileInformationByHandle` (`dwVolumeSerialNumber`, `nFileIndexHigh`/`Low`, `nNumberOfLinks`) or `GetFileInformationByHandleEx(FileIdInfo)` for 128-bit IDs (look up: whether Rust 1.101.0 stabilized `std::os::windows::fs::MetadataExt::volume_serial_number` and `file_index` or if `windows-sys` is required, and how `nNumberOfLinks` works on NTFS) | middle | Fails to compile; `server.json` cannot verify which data folder owns a running server |
| **Private file and folder rights** (keeps keys, database, backups, and temp files readable only by the owner's account) | 18 source files, 38 places (plus 41 test files): `crates/core/src/{home,files,backup_make,backup_second,backups_along,before_start,restore}.rs`, `crates/non/src/{once,save}.rs`, `crates/server/src/{accounts,copies,keyring,settings_file}.rs`, `crates/server/examples/test_copy.rs`, `crates/app/src/{desk,saved,turn}.rs`, `crates/core/src/testing.rs` | Windows DACL via `SetNamedSecurityInfoW` and `SECURITY_ATTRIBUTES` granting `FILE_ALL_ACCESS` to the current user SID (and `SYSTEM` if needed) with `PROTECTED_DACL_SECURITY_INFORMATION` (look up: exact Win32 SID and access-list APIs and whether a `SYSTEM` access entry is needed for Windows backup services) | hard | Other local Windows users on the same PC could read `owner.key`, `keys.json`, and `nonlinear.db` |
| **Folder durability (`sync_folder`), no-replace moves, and two-folder swaps** (survives power cuts during saves, backups, settings edits, and going back to a backup) | 11 source files, 22 places: `crates/core/src/store.rs` (L1052-1060), `crates/core/src/disk.rs` (L28-35), `crates/core/src/files.rs` (L496), `crates/core/src/backup_make.rs` (L106), `crates/core/src/backup_let_go.rs` (L26, L492-523), `crates/core/src/backups_along.rs` (L123-124), `crates/core/src/go_back.rs` (L39, L963, L1023), `crates/server/src/keyring.rs` (L464), `crates/server/src/settings_file.rs` (L24, L163-362), `crates/non/src/save.rs` (L92), `crates/app/src/{note,link}.rs` | `FlushFileBuffers` (`sync_all`) for files; NTFS journals directory renames so `sync_folder` is a no-op (look up: NTFS metadata flush guarantees without admin `FlushFileBuffers` on volume); `MoveFileExW` without `MOVEFILE_REPLACE_EXISTING` for no-replace moves; `ReplaceFileW` for file replacement; 3-step journaled rename for two-folder swap in `go_back.rs` because NTFS has no non-deprecated atomic folder exchange (look up: `MoveFileExW` flags, `ReplaceFileW`, and Transactional NTFS deprecation) | hard | Every file save fails on `File::open(folder)`; going back to a backup cannot swap folders or loses data on crash |
| **Locking one owner at a time** (prevents two servers on one data folder, two starts of the app, or removing an account folder during sign-in) | 5 source files, 6 places: `crates/core/src/home.rs` (L138-145, L425), `crates/non/src/once.rs` (L51-77), `crates/server/src/removed.rs` (L164-167), `crates/app/src/desk.rs` (L117, `/usr/bin/lockf`), `crates/app/src/turn.rs` (L43-95, `/tmp`, `O_NOFOLLOW`, `O_NONBLOCK`) | `std::fs::File::try_lock()` uses `LockFileEx` on files (look up: mandatory locking interaction when another process reads `FolderId` or deletes a file, and lock release on `TerminateProcess`); Windows cannot open or lock a directory, so `removed.rs` and sign-in lock a sibling `.lock` file; `turn.rs` uses `env::temp_dir()` | middle | Account removal always fails on Windows because `File::open(dir)` returns `PermissionDenied`; `turn.rs` fails on `/tmp` |
| **Safe filenames, SQLite URIs, and disk/cloud placeholders** (opens read-only backups safely, ignores Mac junk/cloud placeholders, avoids Windows-forbidden attachment names) | 8 source files, 12 places: `crates/core/src/backup_make.rs` (L7, L256-271 `OsStrExt` URI), `crates/core/src/files.rs` (L767-788), `crates/server/src/copies.rs` (L263-315), `crates/core/src/backup_let_go.rs` (L253-262 `SF_DATALESS`, L547 `._`), `crates/core/src/{backup_keep,backup_needs}.rs` (`.DS_Store`, `._`), `crates/server/src/work.rs` (L8, L29-31, L186 `OsStrExt`), `crates/server/src/git.rs` (L9, L88-114 `OsStrExt`) | SQLite `file:///C:/...` UTF-8 URI with `/` separators (look up: SQLite URI rules for Windows drive letters and network share paths such as `\\server\share`); escape `< > : " \| ? *`, reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`-`9`, `LPT1`-`9`), and trailing dots/spaces when creating copies on disk (look up: complete Windows reserved filename and forbidden character rules); `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` and `FILE_ATTRIBUTE_OFFLINE` for OneDrive cloud placeholders (look up: exact `MetadataExt::file_attributes` bitmasks); `desktop.ini` and `Thumbs.db` ignored beside `.DS_Store` (look up: standard Windows hidden folder metadata filenames) | middle | Backups fail to open (`open_as_it_is`); attachments with `:`, `?`, trailing `.`, or `CON` fail to open on Windows |
| **Sleep-aware clock and free disk space** (keeps claims alive across PC sleep; checks free space before `VACUUM`) | 2 source files, 5 places: `crates/core/src/clock.rs` (L6, L17 `clock_gettime`), `crates/core/src/room.rs` (L14, L97 `statfs`, L121 `access`) | `QueryUnbiasedInterruptTime` (awake time) vs `QueryInterruptTime` and `GetTickCount64` (includes sleep) (look up: exact behavior across Windows Modern Standby and hibernate); `GetDiskFreeSpaceExW` for free bytes (look up: `GetDiskFreeSpaceExW` user-available free bytes on quota disks) | small | Claims expire during sleep; `VACUUM` skips free-space check |
| **Keys of other services** (keeps API keys, carrier keys, and Linear keys out of files, logs, and backups) | 2 source files, 31 places: `crates/server/src/safe.rs` (L18-446 `security-framework`), `crates/linear/src/key.rs` (L49 `apple-native-keyring-store`) | Windows Credential Manager (`CredReadW`, `CredWriteW`, `CredDeleteW`, `CRED_TYPE_GENERIC`, `CRED_PERSIST_LOCAL_MACHINE`) behind `Safe`, unifying `linear/src/key.rs` onto `Safe` (look up: `CRED_MAX_CREDENTIAL_BLOB_SIZE` 2560-byte cap and Windows Credential Manager error codes) | middle | Everyday keys stay only in memory and vanish on restart (already logged cleanly by `safe.rs`) |
| **Mark of the Web on downloaded files** (warns the owner before Windows runs an attachment saved or opened from Nonlinear) | 2 source files, 8 places: `crates/server/src/downloaded.rs` (L8-50 `fsetxattr` `com.apple.quarantine`), `crates/app/src/saved.rs` (L6, L21, L36 `lgetxattr`) | Write `[ZoneTransfer]\r\nZoneId=3\r\n` to `<path>:Zone.Identifier` NTFS alternate data stream before `persist` (look up: exact `Zone.Identifier` format, File Explorer and SmartScreen recognition, and FAT32/exFAT error behavior) | small | Saved or opened attachments carry no Windows download warning |
| **Process trees, non-blocking pipes, executable search, and shutdown signals** (starts and cleanly kills AI checks, `git`, and `gh` with all grandchildren; finds programs on `PATH`; shuts down cleanly) | 8 source files, 29 places: `crates/server/src/programs.rs` (L11-25, L145-151, L583-712), `crates/server/src/gh.rs` (L15-22, L61-65, L282, L304-307), `crates/server/src/git.rs` (L22-27, L66-73, L190-205), `crates/server/src/lib.rs` (L53, L350-351), `crates/server/examples/test_copy.rs` (L29, L213), `crates/app/src/app.rs` (L18, L747-750), `crates/server/src/usage/tokens.rs` (L14, L562 `read_exact_at`), `crates/carry-kit/src/main.rs` (L135 `sh -c`) | Win32 Job Objects (`CreateJobObjectW`, `AssignProcessToJobObject`, `TerminateJobObject`, `CREATE_SUSPENDED`, `CREATE_NO_WINDOW`) (look up: nested Job Object support on Windows 10 and 11); reader threads instead of `fcntl(O_NONBLOCK)`; `PATHEXT` search (`.exe`, `.cmd`, `.bat`); `tokio::signal::windows::{ctrl_c, ctrl_break, ctrl_close, ctrl_shutdown}` (look up: Tokio Windows signal handler availability and semantics); `seek_read` loop on cloned handle for `read_exact_at` (look up: whether Rust `std::os::windows::fs::FileExt::seek_read` advances the file pointer) | hard | Orphaned agent/git subprocesses survive forever; console windows flash on screen; `gh` or `claude` `.cmd` shims are not found |
| **Watching worktrees and local-disk check** (detects agent file edits on local disks while refusing network drives) | 1 source file, 12 places: `crates/server/src/watch.rs` (L22-24, L47, L232 `getrlimit`, L1074-1131 `statfs` `MNT_LOCAL`) | `notify` 9.0 uses `ReadDirectoryChangesW` on Windows (look up: recursive watch behavior and buffer overflow handling in `notify` 9.0); `GetDriveTypeW` (`DRIVE_FIXED`/`DRIVE_REMOVABLE`, refuse `DRIVE_REMOTE`) (look up: `GetDriveTypeW` on network share paths and mapped network drives); no per-folder file-descriptor limit | small | Fails to compile on `statfs` and `getrlimit`; worktrees are not watched |
| **`non run`, process follower, open-file path check, and `non mcp` stdout guard** (wraps agent runs, tracks process exit without being its parent, blocks attaching files from Nonlinear's own folder, keeps MCP JSON clean) | 4 source files, 39 places: `crates/non/src/run.rs` (L10, L143 `.exec()`, L279, L522-525), `crates/non/src/follow.rs` (L19-25, L173 `.current_dir("/")`, L202-204 `setsid`/`/dev/fd`, L243-341 `Kqueue`/`pidfd`), `crates/non/src/from_where.rs` (L10-14, L112-135 `O_NONBLOCK`/`F_GETPATH`/`/proc/self/fd`), `crates/non/src/output.rs` (L7-9, L44-48 `dup2_stdout`) | `non run`: spawn child, pass `child.id()` to `follow`, ignore Ctrl-C in `non` while child owns console, exit with child's code (look up: `SetConsoleCtrlHandler` with `CTRL_C_EVENT`); `follow`: `CREATE_NEW_PROCESS_GROUP \| DETACHED_PROCESS \| CREATE_NO_WINDOW`, `OpenProcess(SYNCHRONIZE)` and `WaitForSingleObject` (look up: Windows process detachment flags and PID wait handles); `from_where`: `GetFinalPathNameByHandleW` (look up: `\\?\` prefix stripping and pipe rejection); `output`: `DuplicateHandle` and `SetStdHandle(STD_OUTPUT_HANDLE, stderr)` (look up: redirecting standard output before Rust `io::stdout()` writes on Windows) | hard | `non run`, `non mcp`, and safe attachment path checks do not compile on Windows |
| **AI program hooks and shell quoting** (generates and recognizes hook commands in Claude Code and Codex settings files) | 4 source files, 10 places: `crates/wire/src/hooks.rs` (L14 `2>/dev/null \|\| true`, L17-51 `/non`), `crates/wire/src/shell.rs` (L4-19 single-quote escaping), `crates/non/src/hooks.rs` (L121-145 `~/.claude`, `$CLAUDE_CONFIG_DIR`, `claude mcp add`), `crates/server/src/hooks.rs` (L88, L233-286, L303 `~/`, L323 `stays`) | Shell quoting and quiet-exit syntax that matches the shell Claude Code and Codex invoke on Windows (look up: whether Claude Code and Codex on Windows execute hooks through Git Bash, PowerShell, or `cmd.exe`, where their Windows settings folders live, and what `PreToolUse` tool matcher name they use on Windows); recognize `non.exe` and `\` paths in `is_hook_command` | middle | Hooks fail to run or fail to be recognized and removed cleanly on Windows |
| **WebView lockdown, window lifecycle, region, idle time, and native alerts** (prevents pages from calling outside hosts or the app bridge; intercepts quit; gets region, clock format, and idle time; moves folders to Recycle Bin) | 4 source files, 80+ places: `crates/app/src/mac.rs` (whole file, 479 lines, `objc2` / `WKContentRuleList` / `WKPreferences` / `applicationShouldTerminate:` / `NSFileManager` / `CGEventSource` / `NSLocale` / `NSAlert`), `crates/app/src/windows.rs` (L18 `tauri://localhost/`, L175 `close_off`), `crates/app/src/leaving.rs` (L7-16), `crates/app/src/trial.rs` (whole file, 908 lines, `objc2` test harness) | WebView2 `ICoreWebView2`: `AddWebResourceRequestedFilter` and `WebResourceRequested` allowlisting only `http://127.0.0.1:<port>/`, Chromium flags disabling preconnect/DNS-prefetch/WebRTC, disabling `window.chrome.webview` IPC (look up: exact WebView2 COM methods, `http://tauri.localhost/` scheme in Tauri 2.13, `incognito` connection pool behavior, and `background_throttling`); `WM_QUERYENDSESSION` and `CloseRequested` quit guard (look up: Windows logoff/shutdown and window close handling in Tauri 2.13); `IFileOperation` or `SHFileOperationW` (`FOF_ALLOWUNDO`) for Recycle Bin (look up: Win32 Recycle Bin API for directories); `GetLastInputInfo` for idle time (look up: `GetLastInputInfo` 32-bit tick wraparound); `GetUserDefaultGeoName` and `GetTimeFormatEx` for region and clock time (look up: ISO region codes and locale clock formatting); `MessageBoxW` or `TaskDialogIndirect` for native modal alerts (look up: Win32 native modal dialog APIs) | hard | No native desktop window (Milestone 1 works in Edge without this) |
| **Desktop notifications, badge, tray menu, start at sign-in, `non` link, sign-in terminal, and Finder actions** (tells the owner when agents need help; starts at sign-in; puts `non.exe` on `PATH`; opens terminal for AI sign-in; opens File Explorer) | 10 source files + 4 scripts: `crates/app/src/notice_center.rs` (302 lines), `crates/app/src/bundle.rs`, `crates/app/src/login.rs` (`LaunchAgents`), `crates/app/src/link.rs` (`~/.local/bin/non` symlink), `crates/app/src/menu.rs` (global menu bar, `icon_templated`, tray title), `crates/app/src/outside.rs` (`Finder`, `Terminal`), `crates/app/src/desk.rs` (`.command`, `lockf`), `crates/app/src/sign_in/*.sh` (4 scripts), `crates/app/src/problem.rs`, `crates/app/src/reasons.rs` | WinRT `ToastNotificationManager` with AppUserModelID and Start Menu shortcut (look up: clickable toast activation without MSIX package identity); `ms-settings:notifications` deep link (look up: Windows 10 and 11 notification settings URI); taskbar overlay icon via `ITaskbarList3::SetOverlayIcon` for waiting count (look up: `ITaskbarList3` overlay icon rules); tray tooltip and context menu (Windows tray has no text beside the icon (look up: Windows taskbar tray API limits)); `tauri-plugin-autostart` Windows Registry `HKCU\...\Run` (look up: `tauri-plugin-autostart` 2.7 Windows behavior); user `PATH` entry or `%LOCALAPPDATA%\Nonlinear\bin\non.cmd` shim instead of symlink (Windows symlinks require Developer Mode or admin rights (look up: `SYMBOLIC_LINK_FLAG_ALLOW_UNPRIVILEGED_CREATE` rules)); PowerShell or Windows Terminal `.ps1` sign-in scripts with sibling `.lock` file; `explorer.exe /select,` via `tauri-plugin-opener` (look up: `tauri-plugin-opener` 2.7 `reveal_item_in_dir` on Windows) | hard | No native tray, notifications, sign-in launcher, or `non` auto-install (manual browser and terminal still work) |
| **Packaging, icons, build guards, and shell scripts** (builds the release app, bundles `non.exe`, verifies licenses and addresses, runs CI parts) | 5 crate files + 9 scripts: `crates/app/tauri.conf.json`, `crates/app/build.rs` (`MACOSX_DEPLOYMENT_TARGET`), `crates/app/whole.rs` (no `.exe`), `crates/core/src/before_start_read_me.txt`, `scripts/{build-app,check-addresses,check-names,check-private,install-webkit,rust-part,test-app-builds,test-guards}.sh`, `scripts/make-icons.py` | `scripts/make-icons.py` generates `icon.ico` using Python Pillow alongside `.icns` (look up: Pillow multi-size ICO export support); Tauri NSIS (`.exe`) or WiX (`.msi`) bundle targets (look up: Tauri 2.13 NSIS defaults, no WiX install needed); `build-windows.ps1`, cross-platform `rust-part.py`, and `check-addresses.py` scanning Windows `.exe` binaries; `before_start_read_me_win.txt` naming File Explorer and system tray | middle | Must build manually with `cargo`; no Windows installer or automated CI guard runs |
| **Web pages: shortcuts, CSS, wording, and browser tests** (shortcuts work with `Ctrl`/`Alt`; layouts look right in Edge/WebView2; UI uses Windows names) | 40+ files in `web/src/` (see counts above) + `web/playwright.config.ts` + `web/tests/` | Canonical `'Mod+...'` in `web/src/keys.ts` (`Ctrl` on Windows, `⌘` on Mac), `Alt+←`/`Alt+→` back/forward, `givenPlatform` from app or `navigator.userAgentData` (look up: current browser support for `navigator.userAgentData.platform`), `isContextClick` helper so `Ctrl+click` is not treated as a context menu on Windows, verify `-webkit-line-clamp` and `field-sizing: content` in Chromium and Edge (look up: current Chromium/Edge support for `-webkit-line-clamp` and `field-sizing: content`), platform-neutral copy, Playwright `chromium` / `msedge` project | middle | `⌘` shortcuts do nothing on Windows keyboards; `Ctrl+click` misbehaves; labels talk about a Mac and Finder |

### The order: browser first, Windows app second

**Smallest thing of use on Windows:** `nonlinear-core`, `nonlinear-server` (built with `--features pages`), and `non.exe`, with the board opened in Microsoft Edge at `http://127.0.0.1:<port>`.

**Why this comes before the Windows desktop app:**

1. **Usable right away.** The owner can run Nonlinear on a real Windows PC, track real issues, run `non` and `non mcp`, wire Claude Code and Codex hooks, test backups and restores, and open every screen in Edge before a single line of WinRT or WebView2 code is written.
2. **Proves the hard safety rules first.** Crash-safe saves, the journaled folder swap for going back to a backup, single-owner folder locking, Windows DACL file rights, Windows Credential Manager, and Job Object process cleanup all live in `wire`, `core`, `server`, and `non`. None of them needs Tauri. Proving them on GitHub's Windows runners first prevents UI work from hiding storage or security bugs.
3. **De-risks WebView2 through Edge first.** WebView2 uses Edge's Chromium engine (look up: WebView2 engine parity with Microsoft Edge). Getting keyboard shortcuts, `Ctrl+click`, font rendering, and Playwright tests green on Chromium/Edge in Phase 3 means the desktop window in Phase 4 inherits already-proven pages.
4. **Clean stopping points.** If work pauses after Task 6, Windows already has a working tracker and CLI in a browser. If it pauses after Task 7, the pages look and feel native on Windows. Only Task 9 adds the desktop window, tray icon, toast notifications, and installer.

### One place for each system difference

Linux work ("Where it runs", Task 13) already started isolating OS code in `crates/wire/src/server_file.rs`, `crates/core/src/disk.rs`, `crates/server/src/downloaded.rs`, `crates/server/src/safe.rs`, `crates/server/src/desk.rs`, `crates/app/src/outside.rs`, and `crates/app/src/notices.rs`. Stage 15 finishes that boundary so no caller outside these modules imports `std::os::unix`, `std::os::windows`, `nix`, `rustix`, `objc2`, or `windows-sys`:

1. **`crates/wire/src/paths.rs` (new, extends `crates/wire/src/server_file.rs`):**
   - `everyday_folder() -> Option<PathBuf>`, `accounts_folder() -> Option<PathBuf>`
   - `file_identity(path: &Path) -> io::Result<FileIdentity>` (`FileIdentity { volume: u64, id: u128, links: u64 }`), `is_same_path(a: &Path, b: &Path) -> bool`
   - `private_file_options() -> OpenOptions`, `make_private_dir(path: &Path) -> io::Result<()>`, `harden_private_file(path: &Path) -> io::Result<()>`
   - `sync_folder(dir: &Path) -> io::Result<()>`
   - `sqlite_immutable_uri(db: &Path) -> io::Result<String>`
   - `safe_copy_name(name: &str) -> String`
   - `max_database_path() -> usize`
   - `find_executable(dirs: &[PathBuf], name: &str) -> Option<PathBuf>`
2. **`crates/core/src/swap.rs` (new):**
   - `move_no_replace(from: &Path, to: &Path) -> Result<(), MoveError>` (`MoveError::{Taken, Unsupported, Failed(io::Error)}`)
   - `exchange_files(one: &Path, other: &Path) -> Result<(), SwapError>` (`SwapError::{NotFound, Unsupported, Failed(io::Error)}`)
   - `exchange_folders(plan: &FolderSwap) -> Result<(), io::Error>` and `recover_folder_swap(data: &Path) -> Result<bool, CoreError>`
   - `is_dataless(found: &Metadata) -> bool`
   - `free_space(folder: &Path) -> Option<u64>`, `same_volume(a: &Path, b: &Path) -> bool`, `sqlite_temp_dir() -> Option<PathBuf>`
   - `awake_and_total_ms() -> (Ms, Ms)` (replaces `rustix::time::clock_gettime` in `crates/core/src/clock.rs`)
3. **`crates/server/src/proc_group.rs` (new):**
   - `ChildTree::spawn(command: Command, kill_on_drop: bool) -> io::Result<ChildTree>`, `ChildTree::has_ended(&mut self) -> bool`, `ChildTree::terminate_graceful(&mut self)`, `ChildTree::kill_all(&mut self) -> Option<i32>`
   - `read_with_limit(stdout: ChildStdout, stderr: ChildStderr, most: usize, patience: Duration, stop: &AtomicBool) -> (Vec<u8>, Vec<u8>, bool)` (reader threads, no `fcntl(O_NONBLOCK)`)
   - `home_by_account() -> Option<PathBuf>`
   - `shutdown_signal() -> io::Result<ShutdownSignal>`
   - `is_local_disk(path: &Path) -> Result<bool, io::Error>`, `watch_room_limit() -> u64`
   - `read_exact_at(file: &File, buf: &mut [u8], offset: u64) -> io::Result<()>`
4. **`crates/server/src/safe.rs` (existing) and `crates/server/src/downloaded.rs` (existing):**
   - `safe.rs` keeps `Safe` and `safe_for(&store, &log)`, adding `WinCred` under `#[cfg(target_os = "windows")]`; `crates/linear/src/key.rs` moves onto `Safe`.
   - `downloaded.rs` changes `mark_as_downloaded(file: &File, path: &Path) -> io::Result<()>` so macOS/Linux use `fsetxattr(file, ...)` and Windows writes `<path>:Zone.Identifier`.
5. **`crates/non/src/os.rs` (new) + `crates/wire/src/shell.rs` and `crates/wire/src/hooks.rs` (existing):**
   - `non::os::run_program(command: Command, follow: &Follow, home: &Path) -> io::Result<u8>`
   - `non::os::spawn_detached(program: &Path, args: &[&str], stdin: &[u8], home: &Path) -> io::Result<Child>` and `ProcessWatch::find(pid: u32) -> Option<ProcessWatch>`
   - `non::os::path_of_open_file(file: &File) -> io::Result<PathBuf>`
   - `non::os::for_a_protocol() -> io::Result<File>`
   - `wire::shell::{ShellKind, quote_for, unquote_for}` and `wire::hooks::hook_command_for(shell, program, non, home)`
6. **`crates/app/src/platform/` (new split of `crates/app/src/mac.rs`):**
   - `platform/mod.rs` defines the small set of functions `app.rs`, `windows.rs`, `desk.rs`, `outside.rs`, `notices.rs`, `link.rs`, `login.rs`, and `turn.rs` call. `platform/mac.rs` keeps the existing macOS code unchanged; `platform/win.rs`, `win_notices.rs`, and `win_link.rs` implement Windows.

### Where a mistake loses work or opens a door

Five operations carry direct risk of data loss or security failure on Windows. Each gets an explicit Windows design and a dedicated failing test:

1. **Saving a file so that a power cut leaves the old or the new one.**
   - *Design:* Write to a sibling temp file in the same folder, apply private DACL, call `sync_all()` (`FlushFileBuffers` (look up: `FlushFileBuffers` durability on NTFS)), replace with `persist` (`MoveFileExW` with `MOVEFILE_REPLACE_EXISTING` (look up: atomicity of `MoveFileExW` replacement on NTFS)) or `persist_noclobber` (`MoveFileExW` without replace (look up: `MoveFileExW` error code when target exists)), and call `paths::sync_folder(dir)` (no-op on Windows NTFS, `fsync` on Unix). Never call `File::open(folder)` directly. Clear read-only flags only on Nonlinear's own replaceable temp copies when needed.
   - *Test:* `saving_a_file_cut_off_leaves_old_or_new_on_windows` (new) in `crates/core/tests/files.rs` and `crates/server/tests/server.rs` (200 concurrent replace-and-read rounds with hard kills; every read sees full old or full new bytes, never half-written, never fails on `sync_folder`).
2. **Two folders that change places (`go_back.rs`).**
   - *Design:* NTFS has no non-deprecated atomic two-folder exchange (look up: Transactional NTFS deprecation) and refuses to rename a directory while any open file handle sits inside it (look up: NTFS directory rename restrictions with open handles). On Windows, `swap::exchange_folders` holds a sibling lock file `above/.going-back-<name>.lock` outside both folders, writes `above/.going-back-move.json` (`{ data, copy, waiting, original }`) and calls `sync_all()`, closes `store` and `home` completely so zero handles remain inside `data`, renames `data -> waiting` (`move_no_replace`), renames `copy -> data` (`move_no_replace`), removes the journal file, then names `waiting` to `"Nonlinear before <day>"` and drops the sibling lock. On every start, `recover_folder_swap(data)` checks for `.going-back-move.json` before `Home::open`: if killed before step 1, it removes the journal; if killed between step 1 and step 2 (`data` missing, `waiting` and `copy` present), it finishes `copy -> data` (or rolls back `waiting -> data` if `copy` is damaged) so `Home::open` never sees a missing folder and never begins an empty database; if killed after step 2, `.going-back` inside `data` finishes naming `waiting`.
   - *Test:* `stopped_hard_at_any_step_there_is_one_whole_data_folder_and_the_next_start_says_which` and `stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which` (`GO_BACK_STOPS=300` in `crates/core/tests/go_back.rs`) running a real child process killed at every step on Windows, asserting one whole folder always exists, zero files are deleted, and recovery completes cleanly.
3. **One owner of the data folder at a time (`home.rs`, `removed.rs`, `turn.rs`).**
   - *Design:* `Home::open` locks `nonlinear.lock` with `File::try_lock()` (`LockFileEx` on Windows (look up: `LockFileEx` mandatory byte-range lock behavior)). `FolderId::of` reads only file metadata/handle identity without writing or reading bytes, so mandatory Windows locks do not block `server.json` checks (verified in Task 1). In `crates/server/src/removed.rs`, replace locking the account directory itself (`File::open(&path)` + `try_lock()`, which fails on Windows) with locking a sibling lock file `<accounts>/<name>.lock`, held by both the sign-in window and `removed.rs`, so moving the folder to Recycle Bin never hits an open handle inside it. In `crates/app/src/turn.rs`, put the startup lock file in `env::temp_dir()`.
   - *Test:* `only_one_process_holds_the_data_folder_even_after_crash` (new) in `crates/core/tests/store.rs`, `claims_race` in `crates/proof/tests/claims_race.rs`, and `removed_account_lock_blocks_removal_while_signing_in` (new) in `crates/server/tests/removed.rs`.
4. **Who may read the key (`safe.rs`, `keyring.rs`, `files.rs`, `home.rs`).**
   - *Design:* Outside keys go into Windows Credential Manager (`CredWriteW` / `CredReadW` / `CredDeleteW`, scoped to the signed-in Windows account, `InMemory` for test folders or when `USERPROFILE` differs from `SHGetKnownFolderPath(FOLDERID_Profile)` (look up: `SHGetKnownFolderPath` behavior when `USERPROFILE` is overridden)). Local key files (`owner.key`, `read.key`, `keys.json`, `server.json`), the data folder, and backups get an explicit Windows DACL granting access only to the current user SID (and `SYSTEM` if Task 1 confirms Windows backup tools need it) with `PROTECTED_DACL_SECURITY_INFORMATION` so parent inheritance cannot widen permissions (look up: `SetNamedSecurityInfoW` with `PROTECTED_DACL_SECURITY_INFORMATION`).
   - *Test:* `private_files_and_folders_allow_only_current_user` (new) in `crates/core/tests/files.rs` and `crates/server/tests/server.rs` (reads the real Windows security descriptor with `GetNamedSecurityInfoW` (look up: reading DACL entries via `GetNamedSecurityInfoW`) and asserts no `Everyone`, `Users`, or `Authenticated Users` access entry exists), plus `safe_tests.rs` unit tests and ignored `windows_credential_manager_round_trip` (new) for manual PC check.
5. **How a program and everything it started is ended (`programs.rs`, `gh.rs`, `git.rs`, `non/src/follow.rs`).**
   - *Design:* `ChildTree` spawns Windows child processes suspended (`CREATE_SUSPENDED | CREATE_NO_WINDOW`), attaches them to a Win32 Job Object (`CreateJobObjectW`, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), and resumes them (`ResumeThread`) (look up: creating suspended child processes and assigning them to a Job Object in Win32). Dropping `ChildTree` or hitting a timeout calls `TerminateJobObject`, ending child and every grandchild in one step and closing stdout/stderr pipes immediately. For `gh.rs` (which deliberately leaves `gh` alive if Nonlinear exits so token refreshes are not cut off), `kill_on_drop` is `false` and only the 10-minute `gives_up` timeout ends it.
   - *Test:* `ending_a_program_ends_its_grandchildren_too` (new) in `crates/server/tests/proc_group.rs` (spawns a child that spawns a grandchild holding stdout open; drops `ChildTree`; asserts both processes exit and pipes close within 1 second).

### Keyboard shortcuts on Windows

All shortcuts stay in one list in `web/src/keys.ts`. Today 21 production files check `event.metaKey` directly and 16 hardcode `⌘`. Stage 15 replaces every direct check with helpers from `web/src/keys.ts`:

- **Platform detection:** The desktop app injects `window.givenPlatform` (`'mac' | 'windows' | 'linux'`) once beside `givenKey` and `givenRegion` in `web/src/given.ts` (read once and deleted). In an ordinary browser, `web/src/given.ts` falls back to `navigator.userAgentData?.platform` and `navigator.platform` / `navigator.userAgent` (look up: current Edge/Safari/Firefox support for `userAgentData.platform`).
- **Canonical bindings in `web/src/keys.ts`:** Bindings store `'Mod+K'`, `'Mod+Z'`, `'Mod+A'`, `'Mod+Enter'`. `readKey` and `isKeyFor` match `metaKey` without `ctrlKey` on Mac, and `ctrlKey` without `metaKey` on Windows and Linux. `capsFor`, `capsOfLine`, and `keyLabel` format `'Mod'` as `'⌘'` on Mac and `'Ctrl'` on Windows and Linux.

| Action | Mac | Windows | Potential system or Edge/WebView2 clash (look up: verify each shortcut in Edge and WebView2 during Task 1) |
|---|---|---|---|
| Command menu (`command`) | `⌘K` | `Ctrl+K` | Edge browser tab focuses address bar search on `Ctrl+K` unless `preventDefault()` succeeds or WebView2 intercepts it (look up: whether Edge web pages can preventDefault `Ctrl+K` and how WebView2 `AreBrowserAcceleratorKeysEnabled` / `AcceleratorKeyPressed` behaves) |
| Undo (`undo`, outside fields) | `⌘Z` | `Ctrl+Z` | None outside text fields; text fields keep native `Ctrl+Z` |
| Select all (`select-all`, in list) | `⌘A` | `Ctrl+A` | None when list handles `preventDefault()` |
| Send / create (`send`) | `⌘Enter` | `Ctrl+Enter` | None |
| Search in view (`view-search.tsx`) | `⌘F` | `Ctrl+F` | Edge/WebView2 Find in Page unless `preventDefault()` or WebView2 accelerator filter catches it (look up: whether WebView2 `AreBrowserAcceleratorKeysEnabled` suppresses `Ctrl+F`) |
| Back / Forward (`own-keys.ts`) | `⌘[` / `⌘]` | `Alt+←` / `Alt+→` | Native Windows/Edge back and forward; `own-keys.ts` intercepts with `preventDefault()` so the in-app router navigates without full reload (look up: whether Edge/WebView2 lets a page cancel `Alt+←` / `Alt+→`) |
| Open link in new window (`own-keys.ts`) | `⌘+click` or middle-click | `Ctrl+click` or middle-click | Browser new-tab click; `click` capture listener calls `preventDefault()` as on Mac |
| Toggle-select a row (`rows.ts`) | `⌘+click` | `Ctrl+click` | Also update `popup.tsx:L137` and `in-place.tsx:L22`: on Windows `Ctrl+left-click` is NOT a context menu |
| Plain keys (`C`, `/`, `?`, `Esc`, `G`+letter, `↑↓←→`, `J`, `K`, `X`, `S`, `P`, `L`, `A`, `Enter`, `Space`) | Same | Same | None |
| **System/browser reserved (`takenWindows` in `keys.ts`)** | `taken` (`⌘Q`, `⌘W`, ...) | `Alt+F4`, `Alt+Tab`, `Ctrl+W`, `Ctrl+Q`, `Ctrl+N`, `Ctrl+T`, `Ctrl+Shift+T`, `Ctrl+R`, `F5`, `Ctrl+F5`, `F12`, `Ctrl+Shift+I`, `Ctrl+P`, `Ctrl+S`, `Ctrl+O`, `Ctrl+L`, `Ctrl+H`, `Ctrl+J`, `Ctrl+U`, `Ctrl++`, `Ctrl+-`, `Ctrl+0`, `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Ctrl+Y`, `Ctrl+Shift+Z`, `Alt+←`, `Alt+→` | Reserved by Windows and Edge/WebView2 (look up: complete Edge/WebView2 reserved accelerator list); unit test in `keys.test.ts` asserts no Nonlinear binding collides with either `taken` or `takenWindows` |

### Tests on GitHub's Windows computers

Today `.github/workflows/ci.yml` runs 7 Linux Rust parts (`rust`, 25 min timeout each), 8 Linux Playwright WebKit shards (`browser`, 25 min each), plus on `macos-latest` per PR: `mac` (30 min, selective OS tests + workspace clippy), `app` (60 min, release build + address check), `page` (45 min, real-window security tries), and `look` (30 min, `look.spec` + `texts.spec`). Full Mac Rust (`checks`, 45 min) and full Mac browser (`e2e (1)/(2)`, 45 min each) run on pushes to `main`.

GitHub's standard `windows-latest` runners are free for public repositories (look up: current GitHub Actions public-repo Windows runner specs, concurrency limit, and fair-use rules), but Rust compiles and process-spawning tests run slower on `windows-latest` than on `ubuntu-latest` due to Windows Defender real-time scanning and NTFS process creation cost (look up: whether disabling Defender scanning on the runner work directory is permitted/effective on `windows-latest`).

**Phased CI plan (keeping PR wait times close to today's `mac` job):**

1. **With Tasks 2 to 6 (`windows` PR job, mirrors `mac`):** Runs `cargo clippy --workspace --exclude nonlinear-app --all-targets --locked -- -D warnings`, then the Windows-sensitive Rust tests: `nonlinear-wire`, `nonlinear-linear`, `nonlinear-core` (`--lib` plus `before_start`, `files`, `go_back`, `home`, `store`), `nonlinear-server` (`--lib` plus `copies`, `hooks`, `removed`, `safe`, `watch`, `window`), `non` (`--lib` plus `attaching`, `everyday`, `hook`, `mcp`, `run`), `nonlinear-proof` (`claims_race`), plus `check-addresses` on `nonlinear-server.exe`, `non.exe`, and `kit-carrier.exe`. Timeout: 35 min.
2. **With Task 7 (`look-windows` PR job, mirrors `look`):** Runs on `windows-latest` with Playwright's Chromium/Edge project for `look.spec`, `texts.spec`, and keyboard-shortcut specs (verifying Windows DirectWrite font metrics (look up: DirectWrite font rendering in Playwright Chromium/Edge) and `Ctrl Enter` key-cap widths). Timeout: 30 min. Full Edge browser shards run on `main` (and `try/` via `try.yml`).
3. **With Task 8 (full Windows Rust suite on `main` and `try/`):** Splits non-app crates across Windows shards using a cross-platform `scripts/rust-part.py` (new) so `main` runs every single non-app Rust test on Windows, Linux, and macOS.
4. **With Task 9 (`win-app` and `win-page` PR jobs, mirror `app` and `page`):** `win-app` builds the unsigned Windows desktop bundle with `non.exe` inside, verifies licenses and `check-addresses`, and runs `everyday` release tests. `win-page` tries opening one real WebView2 window (`a_window_opens_here`); if `windows-latest` has no interactive desktop session (look up: whether `windows-latest` exposes an interactive desktop session for WebView2), it warns and stays green just like `page` on `macos-latest`.
5. **Tried only on the owner's real Windows PC (never in CI):** Interactive Windows Credential Manager across a reboot, SmartScreen and Smart App Control on an unsigned download, real Windows Toast notifications and Focus Assist, real Claude Code / Codex / Antigravity / `gh` installations on Windows, PC sleep/hibernate wake cycle, real Recycle Bin and File Explorer recovery, real Narrator/NVDA screen reader pass, and antivirus interaction during `go_back`.

### What costs money and what doesn't

**The first Windows version costs nothing ($0).** GitHub builds the unsigned installer (`.exe` via NSIS or `.msi` or portable `.zip`) on free `windows-latest` runners and publishes it on GitHub Releases. Building from source on any Windows PC always stays free and unsigned.

**What a person sees on an unsigned Windows app:**

- **Microsoft Defender SmartScreen** shows a blue "Windows protected your PC" screen on first launch. A person clicks **"More info"** and then **"Run anyway"** (look up: exact current Windows 11 SmartScreen wording and flow).
- **Windows 11 Smart App Control**, if turned on (default on clean Windows 11 22H2+ installs (look up: current Windows 11 Smart App Control default state)), **refuses to run an unsigned app with no "Run anyway" button** (look up: whether Smart App Control still offers no override for unsigned executables). Turning Smart App Control off cannot be reversed without resetting Windows (look up: current Windows 11 Smart App Control toggle rule). The release page states this plainly before download, and notes that building from source on the PC works without changing Smart App Control.
- **Antivirus false positives** are more likely on unsigned executables until a build gains reputation (look up: Microsoft Defender SmartScreen and antivirus reputation rules for unsigned Rust/Tauri binaries).

**Optional paths later (only if the owner chooses; none is the first choice):**

| Option | Cost (look up: verify current prices and terms before choosing any paid or third-party option) | What it solves | Trade-off |
|---|---|---|---|
| **Unsigned release** *(first choice)* | $0 | Works for the owner and technical testers | SmartScreen warning; blocked when Smart App Control is on |
| **SignPath Foundation** (open-source signing) | $0 for qualifying open-source projects (look up: current eligibility, governance, and SmartScreen/Smart App Control standing) | Signed builds at $0 if accepted | Application and open-source policy requirements; third-party build pipeline |
| **Microsoft Trusted Signing** | Paid monthly subscription (look up: current Azure Trusted Signing pricing, individual-developer eligibility outside US/Canada/EU, and immediate SmartScreen reputation) | Clears SmartScreen and Smart App Control | Recurring monthly fee and identity verification; publisher's legal name appears in the signature (same privacy question as Stage 13 Decision 1) |
| **Standard or extended code-signing certificate** | Annual fee plus hardware signing key or cloud key store (look up: current CA/B Forum hardware key rules and standard vs extended certificate SmartScreen reputation) | Signed installer outside any store | Expensive yearly; standard certificates still warn until download reputation builds |
| **Microsoft Store (MSIX)** | One-time developer account fee (look up: current Microsoft Store individual registration fee, which Microsoft announced changing in some regions, and Store policy on desktop apps running CLI tools) | Microsoft signs the package itself, clearing SmartScreen and Smart App Control | Store review process; MSIX package container rules for calling `non.exe`, `git`, and AI CLIs (look up: MSIX `runFullTrust` capabilities for running external CLI tools) |

### Six rules for new code from today on

These cost nothing extra while Mac work goes on. They stay in this plan (not in `AGENTS.md`).

1. **Use `Path` components and `env::split_paths`, never `/` string checks or `:` splits or `OsStrExt::as_bytes`.** Today `crates/non/src/run.rs:L522-525` checks `program.contains('/')` with fallback `"/usr/bin:/bin"`, and `crates/wire/src/hooks.rs:L51` checks `non.ends_with("/non")`. Use `std::path::MAIN_SEPARATOR` / `is_separator`, `Path::file_stem`, and `env::split_paths`.
2. **Never call `File::open` on a folder and never `try_lock()` a folder.** Today `crates/core/src/store.rs:L1059` (`File::open(dir)`), `crates/core/src/files.rs:L496`, `crates/server/src/keyring.rs:L464`, and `crates/server/src/removed.rs:L164-167` (`fs::File::open(&path)` + `folder.try_lock()`) open directories as files, which fails on Windows. Always go through `sync_folder` and lock a plain file.
3. **Never write a user-supplied filename to disk without guarding Windows-forbidden names.** `crates/core/src/backup_keep.rs:L18` already uses hyphens (`%Y-%m-%dT%H-%M-%SZ`) instead of `:`, whereas `crates/core/src/files.rs:L767-788` and `crates/server/src/copies.rs:L263` write attachment names straight to disk without guarding `< > : " | ? *`, trailing dots/spaces, or `CON`/`NUL`/`PRN`/`AUX`/`COM1`-`9`/`LPT1`-`9` (look up: complete Windows reserved filename and forbidden character rules).
4. **Keep `std::os::unix`, `nix`, `rustix`, and `objc2` inside the OS boundary modules.** Today `crates/core/src/home.rs:L7`, `crates/core/src/backup_opened.rs:L11`, `crates/core/src/backup_needs.rs:L14`, and `crates/server/src/copies.rs:L15` each import `MetadataExt` directly for `(dev, ino)` and `0o600`/`0o700`. Put any new file-identity, permission, or process call in one helper.
5. **Never check `event.metaKey` or hardcode `⌘` in a React screen or part.** Today seven screens (including `web/src/parts/question.tsx:L206`, `web/src/screens/issue/activity.tsx:L269`, and `web/src/screens/issues/view-search.tsx:L26`) test `event.metaKey` directly and write `keys="⌘ Enter"`. Route every shortcut and key cap through `web/src/keys.ts`.
6. **Prefer pure Rust helpers over `/bin/sh`, `/bin/cp`, `/bin/kill`, `mkfifo`, and `stand_in` shell scripts in new tests.** Today `crates/core/src/testing.rs:L109-122` writes Unix shell scripts and 79 non-app test files call Unix tools. Use `std::fs` and Rust child binaries (as `crates/server/src/safe_tests.rs:L131` does with `env::current_exe()`) whenever a test isn't specifically testing a Unix shell.

## What can be set

Each row follows Stage 13's table (`crates/wire/src/settings.rs`, planned in Stage 13) and rule 12 of the design (2.1). Settings that already exist in Stage 13 (such as checking for updates and backup retention) are reused, not duplicated.

| Setting | First choice, and why | The other choices | What can go wrong |
|---|---|---|---|
| **Start Nonlinear when I sign in to Windows** | **Off.** Most people want to see the app work before it starts on its own every day | On (adds a per-user Windows Run entry (look up: `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` behavior)) | Moving or deleting the app folder leaves a broken sign-in entry until you turn it off and on again. |
| **Let agents find `non.exe` on Windows `PATH`** | **Off** until you press yes, because Nonlinear never changes your Windows environment unasked | Put Nonlinear's `bin` folder on your user `PATH` (look up: `HKCU\Environment` user `PATH` update and `WM_SETTINGCHANGE` broadcast) / leave it off | Another program named `non` earlier on `PATH` still runs first, and moving Nonlinear breaks the entry. |
| **Tell me with Windows notifications** | **Off** until you turn it on, so Nonlinear doesn't pop up banners before you ask | On (with per-event choices, same as Stage 1b/13) | While Windows Focus Assist / Do Not Disturb is on (look up: Windows 11 notification queueing behavior), banners wait quietly in Notification Center until you open it. |
| **Shell for AI program hooks on Windows** | **As each program expects** (decided from Task 1's trial), so hooks work without hand-editing | Git Bash / PowerShell / Command Prompt | Picking a shell that Claude Code or Codex does not invoke on Windows stops hooks from running silently. |
| **How long Nonlinear waits for a credential or helper program on Windows** | **10 seconds** for Windows Credential Manager, **3 seconds** for an AI program check, so a stuck tool cannot freeze the board | A number of seconds of your own / **Never give up** (`None`) | With "Never give up", a hung credential dialog or helper program can hold its queue until you close it. |
| **How long `"Nonlinear before <day>"` folders stay after going back to a backup** | **For ever** (`None`), because Nonlinear never deletes your old board on its own | A number of days / remove only by hand | A folder removed after a number of days is gone for good if you later realize you needed something from it. |
| **Where the Windows data folder lies** | **`%LOCALAPPDATA%\Nonlinear`**, a local folder that Windows does not roam over a network | Another local folder (via [Where work is saved](2026-12-27-where-work-is-saved.md), Task 10). Network drives and OneDrive-synced folders (look up: OneDrive sync lock and conflict behavior on live SQLite WAL databases) show SQLite's WAL fact and offer backups there instead | Putting the live database on a network or OneDrive-synced folder can corrupt SQLite while it writes. |

## What only the owner can decide

| Question | Recommendation | If you say nothing |
|---|---|---|
| **1. Keep the first Windows download unsigned ($0), or apply for free open-source signing (SignPath) / pay for signing or Microsoft Store?** | Keep the first release unsigned ($0) for your PC and testers who know SmartScreen. Before sharing with strangers, check SignPath Foundation ($0 if eligible (look up: SignPath Foundation current eligibility and terms)) before any paid certificate or Store fee | Stays unsigned ($0), with the SmartScreen and Smart App Control note on the download page |
| **2. Which Windows versions and chips are supported?** | 64-bit Windows 10 (with WebView2) and Windows 11 on x64 (`x86_64-pc-windows-msvc`). Offer Windows on ARM64 (`aarch64-pc-windows-msvc`) only with "Not tried yet. It may not work" (note: Windows 10 standard support ended in October 2025 (look up: Windows 10 end-of-support date and current WebView2 support on Windows 10)) | x64 Windows 10 and 11 only; ARM64 marked "Not tried yet" |
| **3. Try Milestone 1 (core, server, `non`, and Edge) on your PC before building the Tauri Windows app?** | Yes. Trying Milestone 1 first catches real Windows hook, NTFS, and shortcut issues before the WebView2 and WinRT app work begins | Pause after Task 7 for your browser trial before starting Task 9 |
| **4. Move `crates/linear/src/key.rs` onto `Safe` so Windows has one Credential Manager path instead of two?** | Yes. One `Safe` backend means one Windows Credential Manager implementation, one audit surface, and no second keyring crate | Move `crates/linear/src/key.rs` onto `Safe` in Task 5 |
| **5. If Windows 11 Smart App Control is on on your PC, how do you want to run the first unsigned desktop app trial?** | Build from source on that PC (or run `cargo` locally) so you do not have to turn Smart App Control off, because Windows 11 does not let you turn it back on without resetting Windows (look up: whether Windows 11 still requires a reset to re-enable Smart App Control) | Build from source on the PC for Task 1 and Task 10 |

## Try these first

Short throwaway tests at the start of Stage 15 (Task 1), before writing production Windows code. None requires a paid service.

| Question | What we expect (look up: confirm every expectation below during Task 1 before writing production code) | What to do if it fails |
|---|---|---|
| 1. Does `windows-latest` on GitHub compile `nonlinear-core`, `nonlinear-server`, and `non` and run 200-process `claims_race` within 20 minutes? | Yes, though slower than Linux due to NTFS process spawn and Defender scanning (look up: `windows-latest` vCPU count and Defender behavior) | Split Windows CI into more parallel parts, or reduce concurrency in `claims_race` on Windows like `proof-times.txt` already monitors on Mac |
| 2. Does `std::fs::File::try_lock()` (`LockFileEx`) let another process read `FolderId` (`GetFileInformationByHandle`) without failing, and release immediately after `TerminateProcess`? | Metadata handle open (`0` access mask) should not collide with byte-range locks, and the kernel releases locks on process exit (look up: `LockFileEx` interaction with `GetFileInformationByHandle` and `TerminateProcess`) | Open `FolderId::of` with zero desired access (`FILE_READ_ATTRIBUTES` only), or read `FolderId` from a sibling un-locked marker file |
| 3. Does the 3-step journaled folder swap in `go_back.rs` survive 300 hard kills on NTFS while Windows Defender is active? | Closing `store` and `home` releases all handles; occasionally Defender briefly holds a newly written file causing transient `ERROR_SHARING_VIOLATION` (look up: Windows Defender transient sharing violations during directory renames) | Retry transient `ERROR_SHARING_VIOLATION` / `ERROR_ACCESS_DENIED` with short bounded backoff before failing or rolling back |
| 4. Does writing `<path>:Zone.Identifier` (`ZoneId=3`) mark a file on NTFS so Windows Explorer warns on launch, and what error comes back on FAT32/exFAT? | Works on NTFS; fails with `ERROR_INVALID_NAME` or `ERROR_NOT_SUPPORTED` on FAT32/exFAT (look up: exact error codes when writing `:Zone.Identifier` on FAT32 and exFAT) | Refuse to open or save executable kinds onto FAT32/exFAT without Mark of the Web, or tell the owner plainly why a non-NTFS disk cannot carry the download warning |
| 5. How do real Claude Code and Codex installations on Windows store their settings, invoke hook commands (Git Bash vs PowerShell vs `cmd.exe`), and name their shell tool matcher? | Settings under `%USERPROFILE%\.claude` and `%USERPROFILE%\.codex` (or `CLAUDE_CONFIG_DIR` / `CODEX_HOME`); hook shell and matcher name differ or may require Git Bash (look up: current Claude Code and Codex Windows hook documentation) | Match the exact shell and matcher observed on the real PC, and keep `non hooks show` printing both the verified command and a manual note if a program has no Windows hooks yet |
| 6. On WebView2, do `incognito(true)` (10 windows), `background_throttling(Disabled)`, `WebResourceRequested` + Chromium flags blocking preconnect/DNS-prefetch/WebRTC, and disabling `window.chrome.webview` IPC all hold? | WebView2 supports per-window InPrivate profiles, `WebResourceRequested`, and Chromium switches, and uses `http://tauri.localhost/` (look up: Tauri 2.13 WebView2 APIs and connection limits) | If `incognito(true)` shares one connection pool on WebView2, give each window a temporary user-data folder or WebSocket channel; if a Chromium flag cannot stop DNS prefetch, document and test with a local DNS sinkhole |
| 7. Can a page in standalone Edge and in WebView2 catch `Ctrl+K`, `Ctrl+F`, and `Alt+←` / `Alt+→` with `preventDefault()`? | `Ctrl+F` and `Alt+←`/`Alt+→` usually cancel cleanly; `Ctrl+K` in Edge browser tabs may focus the address bar (look up: Edge vs WebView2 `preventDefault` behavior for `Ctrl+K`, `Ctrl+F`, and `Alt+←`/`Alt+→`) | In WebView2, block browser accelerators with `AreBrowserAcceleratorKeysEnabled = false` (look up: WebView2 `AreBrowserAcceleratorKeysEnabled` API); in standalone Edge browser tabs, offer `/` and `Ctrl+Shift+K` as fallback if Edge steals `Ctrl+K` |
| 8. Can `windows-latest` on GitHub open a real WebView2 window for `win-page` security tries? | GitHub's `windows-latest` runs a desktop session where WebView2 may or may not render without GPU (look up: WebView2 headless/software rendering on GitHub `windows-latest`) | Gate `win-page` on `a_window_opens_here` with warning-only fallback, matching `page` in `.github/workflows/ci.yml` |
| 9. Do clickable WinRT Toast notifications work from an unsigned, non-MSIX Windows `.exe`? | Requires registering an AppUserModelID and a Start Menu shortcut (look up: Win32 non-packaged toast activation requirements) | Fall back to tray balloon or in-app inbox notice when no Start Menu shortcut exists (as in portable/dev builds), matching Mac's `NoCenter` for unsigned `cargo` builds |
| 10. Do `tauri-plugin-autostart` (Registry Run) and `tauri-plugin-single-instance` (named mutex/pipe) isolate test copies with per-folder identifiers on Windows? | Yes, keyed by identifier and app name (look up: Tauri 2.13 Windows plugin behavior) | Keep `Turn` lock file in `env::temp_dir()` keyed by `app.config().identifier` so test copies never collide with the everyday app |

## Global Constraints

Everything in `AGENTS.md`, `docs/superpowers/plans/README.md`, and the design (2.1) holds, plus:

- **Costs nothing.** Every build, test, and first Windows release runs at $0 with no paid certificate, no card, and no Microsoft Store fee.
- **One OS boundary per job.** No new `#[cfg(target_os = ...)]`, `std::os::unix`, `std::os::windows`, `nix`, `rustix`, `objc2`, or `windows-sys` calls outside the boundary modules listed in "One place for each system difference".
- **`unsafe` stays tightly fenced.** Workspace `unsafe_code = "forbid"` stays on for all non-app crates where possible; if direct Windows system calls (`windows-sys`) require `unsafe` inside `paths.rs`, `swap.rs`, `proc_group.rs`, `safe.rs`, or `non/src/os.rs`, isolate it in one small `win_sys` submodule per crate with crate-level `allow(unsafe_code)`, minimal lines, and a `SAFETY:` comment on every call. In `crates/app`, `unsafe` stays only in `platform/mac.rs`, `notice_center.rs`, `platform/win.rs`, `win_notices.rs`, and `trial.rs`.
- **Never weaken Mac or Linux invariants.** Every existing macOS and Linux test stays green; no Mac security check (such as `calls_nobody` or `page` tries) is loosened to make Windows pass.
- **Honest platform wording.** Plain English everywhere. On Windows, user-facing messages say "this PC" (or "this computer"), "File Explorer", "Recycle Bin", "Windows Settings", and `Ctrl` / `Alt`. On Mac, existing wording stays true. No em dashes and no exclamation marks in any text shown to a person.
- **No built-in names, no secrets in logs or backups, no unlisted web addresses.** Every new Windows crate's license is checked with `cargo deny check licenses`, and every Windows binary passes `scripts/check-addresses.sh` against `docs/addresses.txt`.
- **Read against the code first.** Because Stage 15 comes after the Mac version is in real use, the first step of each task is to check its file paths and line numbers against `main` as it stands then.

## Review Focus

The five things most likely to hurt a person on Windows, each pinned by its test and task:

1. **Going back to a backup is cut off between moving the old folder aside and moving the backup into place, leaving no data folder or starting an empty database.** Pinned by `stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which` (`GO_BACK_STOPS=300`) in **Task 3**.
2. **A key file or database on a shared Windows PC is readable by another local Windows user because Unix `0o600`/`0o700` modes have no effect on NTFS.** Pinned by `private_files_and_folders_allow_only_current_user` in **Task 2** and `windows_credential_manager_round_trip` in **Task 5**.
3. **Stopping an AI check, `git`, or `non run` kills only the immediate child and leaves grandchild processes alive holding pipes open or writing into a removed account folder.** Pinned by `ending_a_program_ends_its_grandchildren_too` in **Task 4** and `non_run_waits_and_companion_detects_exit_on_windows` in **Task 6**.
4. **A page inside WebView2 sends the window's key to another computer through preconnect, DNS prefetch, WebRTC, or the page-to-app bridge.** Pinned by `a_page_cant_send_anything_out_in_a_name` and `a_page_has_no_entrance_to_the_app` on Windows in **Task 9**.
5. **An attachment with a Windows-forbidden filename (`:`, `?`, trailing dot, `CON.txt`) breaks opening copies, or a hook command with POSIX shell syntax silently fails to run in Claude Code or Codex on Windows.** Pinned by `windows_forbidden_attachment_names_open_safely` in **Task 5** and `windows_hook_commands_round_trip_and_run` in **Task 6**.

## File Structure

```
docs/notes/windows-trial.md                     (new) Task 1 trial results on a real PC and windows-latest
docs/notes/windows-results.md                   (new) Task 10 final proof and owner checklist results
docs/security/windows.md                        (new) Task 10 Windows threat model and attack results
crates/wire/src/paths.rs                        (new) Task 2 shared folders, FileIdentity, DACL, sync_folder, URI, safe_copy_name, find_executable
crates/wire/src/shell.rs, hooks.rs              Task 6 Windows shell quoting and hook commands
crates/core/src/swap.rs                         (new) Task 3 no-replace moves, journaled folder swap, dataless, free space, sleep clock
crates/core/src/before_start_read_me_win.txt    (new) Task 2 Windows manual recovery instructions
crates/server/src/proc_group.rs                 (new) Task 4 Job Objects, reader threads, signals, local disk, read_exact_at
crates/server/src/safe.rs, downloaded.rs        Task 5 Windows Credential Manager and Zone.Identifier Mark of the Web
crates/non/src/os.rs                            (new) Task 6 Windows non run, detached follower, path_of_open_file, MCP stdout guard
crates/app/src/platform/{mod,mac,win}.rs        (new) Task 9 split platform boundary for macOS and Windows (WebView2, Recycle Bin, etc.)
crates/app/src/win_notices.rs, win_link.rs      (new) Task 9 Windows Toast notifications and user PATH shim for non.exe
crates/app/src/sign_in/{claude,codex,antigravity,github}.ps1  (new) Task 9 Windows sign-in terminal scripts
scripts/rust-part.py, scripts/check-addresses.py (new) Task 8 cross-platform Rust CI shards and address scanner
scripts/build-windows.ps1, scripts/test-app-builds.ps1 (new) Task 9 Windows release build and release-build guard
web/src/given.ts, web/src/keys.ts, web/src/platform.ts (new) Task 7 givenPlatform and one cross-platform shortcut table
```

## Order

```
Task 1 (trials on PC + windows-latest)
  ▸ Task 2 (paths, identity, DACL)
  ▸ Task 3 (swaps, locks, room, sleep clock: core passes on Windows)
  ▸ Task 4 (process trees, signals, watch, removed)
  ▸ Task 5 (WinCred, Mark of the Web, copy names: server + linear pass on Windows)
  ▸ Task 6 (non, hooks, proof: Milestone 1 works on Windows in Edge)
  ── owner tries Milestone 1 on real PC ──
  ▸ Task 7 (web shortcuts, wording, Chromium/Edge tests)
  ▸ Task 8 (Windows CI and cross-platform guard scripts)
  ▸ Task 9 (Windows desktop app in crates/app + installer)
  ▸ Task 10 (attack, hard-stop proofs, owner's manual PC checklist)
```

Tasks 2 and 7 do not wait for each other once Task 1 finishes (Task 7 only touches `web/` and `crates/app` / `crates/server` `givenPlatform` wiring, which can land cleanly via `web/src/keys.ts` first). Every other task builds on the previous one.

---

# The tasks

### Task 1: Trials on a real Windows PC and on GitHub's Windows runner

**Files:** Create: `docs/notes/windows-trial.md` (new). Throwaway probe code stays outside the repository in a temporary folder.

**Interfaces:** Consumes: none. Produces: verified answers for all 10 rows of "Try these first", deciding fallbacks before production code is written.

- [ ] **Step 1:** Run rows 1, 2, 3, 4, 6, 7, 8, and 10 of "Try these first" with small throwaway Rust/Playwright probes on a `try/` branch using `windows-latest` and on the owner's Windows PC.
- [ ] **Step 2 (owner):** On the real Windows PC, run rows 5 (Claude Code and Codex hook shell, config paths, and tool matcher) and 9 (unsigned WinRT toast click activation), plus check whether Windows 11 Smart App Control is on.
- [ ] **Step 3:** Record every answer as **seen**, **read**, or **not known yet** in `docs/notes/windows-trial.md`, and update any fallback in Tasks 2 to 9 that a failed trial triggers.
- [ ] **Step 4:** Commit: `git commit -m "docs: record what the Windows trials showed"`

**Can be tried by itself:** Reading `docs/notes/windows-trial.md` settles every Windows assumption before any crate changes.

---

### Task 2: Shared filesystem paths, identity, private Windows rights, and safe copy names

**Files:** Create: `crates/wire/src/paths.rs` (new), `crates/wire/tests/paths.rs` (new), `crates/core/src/before_start_read_me_win.txt` (new). Modify: `Cargo.toml` (pin `windows-sys` under Windows target), `crates/wire/Cargo.toml`, `crates/wire/src/{lib,server_file}.rs`, `crates/core/src/{home,files,backup_known,backup_needs,backup_opened,backup_make,backup_second,backups_along,before_start,restore,sizes,store,disk}.rs`, `crates/server/tests/read_me.rs`. Test: `crates/wire/tests/paths.rs`, `crates/core/tests/files.rs`, `crates/core/tests/home.rs`, `crates/server/tests/read_me.rs`.

**Interfaces.** Consumes: `nonlinear_wire::name_key`, `nonlinear_wire::plain`. Produces in `crates/wire/src/paths.rs` (new):
```rust
pub struct FileIdentity { pub volume: u64, pub id: u128, pub links: u64 }
pub fn everyday_folder() -> Option<PathBuf>;
pub fn accounts_folder() -> Option<PathBuf>;
pub fn file_identity(path: &Path) -> io::Result<FileIdentity>;
pub fn is_same_path(a: &Path, b: &Path) -> bool;
pub fn private_file_options() -> fs::OpenOptions;
pub fn make_private_dir(path: &Path) -> io::Result<()>;
pub fn harden_private_file(path: &Path) -> io::Result<()>;
pub fn sync_folder(dir: &Path) -> io::Result<()>;
pub fn sqlite_immutable_uri(db: &Path) -> io::Result<String>;
pub fn safe_copy_name(name: &str) -> String;
pub fn max_database_path() -> usize;
pub fn find_executable(dirs: &[PathBuf], name: &str) -> Option<PathBuf>;
```
`FolderId` in `crates/wire/src/server_file.rs` changes its fields to `{ volume: u64, id: u128 }` (since `server.json` is written for one running server and read only by the matching `non` build).

- [ ] **Step 1: Write the failing tests** (in `crates/wire/tests/paths.rs`, `crates/core/tests/files.rs`, `crates/core/tests/home.rs`, `crates/server/tests/read_me.rs`):
  - `everyday_folder_uses_local_app_data_on_windows` (new): asserts Windows resolves `%LOCALAPPDATA%\Nonlinear` and `%LOCALAPPDATA%\Nonlinear Accounts` while macOS and Linux paths stay unchanged.
  - `file_identity_distinguishes_files_and_counts_hard_links` (new): asserts two distinct files have different `FileIdentity`, a hard link has the same `(volume, id)` with `links == 2`, and `FolderId::of` refuses a hard-linked `nonlinear.lock`.
  - `private_files_and_folders_allow_only_current_user` (new): on Windows, reads the security descriptor via `GetNamedSecurityInfoW` (look up: reading DACL entries via `GetNamedSecurityInfoW`) and asserts the data folder and a private file grant access only to the current user SID (and `SYSTEM` if Task 1 requires it), with `PROTECTED_DACL_SECURITY_INFORMATION` and no `Everyone` or `Users` entry; on Unix, asserts `0o700` / `0o600`.
  - `sync_folder_succeeds_without_opening_folder_as_file_on_windows` (new): asserts `sync_folder` succeeds on an existing directory on Windows and still syncs on Unix.
  - `sqlite_immutable_uri_opens_windows_drive_and_spaces_paths` (new): asserts `open_as_it_is` opens a read-only database at paths containing drive letters, spaces, `#`, `%`, and non-ASCII characters without writing `-wal` or `-shm`.
  - `safe_copy_name_guards_windows_reserved_and_forbidden_names` (new): asserts `< > : " | ? *`, trailing dots and spaces, and `CON`, `PRN`, `AUX`, `NUL`, `COM1`, `LPT1` (with or without extensions, any case) become valid Windows filenames while normal names stay unchanged.
  - `find_executable_resolves_windows_pathext` (new): finds `.exe` and `.cmd` shims on Windows via `PATHEXT` and executable bits on Unix; ignores directories.
  - `saving_a_file_cut_off_leaves_old_or_new_on_windows` (new): replaces a saved file 200 times across threads/processes and asserts every read sees complete old or complete new bytes and `sync_folder` never errors.
  - `real_data_folder_refused_with_windows_case_and_separators` (new): asserts `Home::open` refuses `%LOCALAPPDATA%\nonlinear`, mixed case, `..`, and directory junctions or symlinks leading into it.
  - `read_me_steps_match_windows_recovery_text` (in `crates/server/tests/read_me.rs`): asserts `before_start_read_me_win.txt` is written on Windows and its File Explorer steps match the real files on disk.
- [ ] **Step 2: Run the failing tests** on macOS/Linux and Windows (`cargo test -p nonlinear-wire -p nonlinear-core --locked`). Confirm the new tests fail.
- [ ] **Step 3: Implement** `crates/wire/src/paths.rs` and replace direct `MetadataExt`, `PermissionsExt`, `DirBuilderExt`, `OpenOptionsExt`, `OsStrExt`, and `File::open(folder).sync_all()` calls in `wire` and `core` (leaving only `swap`/`room`/`clock` for Task 3). Write `crates/core/src/before_start_read_me_win.txt` with File Explorer and system tray steps, selected on Windows, and keep `crates/server/tests/read_me.rs` aligned per `AGENTS.md`.
- [ ] **Step 4: Run** `cargo fmt --check`, `cargo clippy -p nonlinear-wire --all-targets --locked -- -D warnings`, `cargo test -p nonlinear-wire --locked`, and `cargo test -p nonlinear-core --test files --test home --locked`. Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "wire, core: unify paths, file identity, private rights and safe copy names"`

**Can be tried by itself:** `nonlinear-wire` compiles and passes all tests on Windows, Linux, and macOS, with verified Windows DACL isolation.

---

### Task 3: Crash-safe swaps, locks, disk room, and sleep clock in `core`

**Files:** Create: `crates/core/src/swap.rs` (new), `crates/core/tests/swap.rs` (new). Modify: `crates/core/Cargo.toml` (gate `rustix` under `[target.'cfg(unix)'.dependencies]`, add `windows-sys` under Windows), `crates/core/src/{go_back,backup_let_go,backups_along,room,clock,home,store,testing}.rs`, `crates/carry-kit/src/main.rs`, `crates/core/tests/{go_back,store,before_start,backup,let_go}.rs`. Test: `crates/core/tests/swap.rs`, `crates/core/tests/go_back.rs`, `crates/core/tests/store.rs`.

**Interfaces.** Consumes: `nonlinear_wire::paths::{file_identity, sync_folder, make_private_dir}`. Produces in `crates/core/src/swap.rs` (new):
```rust
pub enum MoveError { Taken, Unsupported, Failed(io::Error) }
pub enum SwapError { NotFound, Unsupported, Failed(io::Error) }
pub struct FolderSwap<'a> { pub data: &'a Path, pub copy: &'a Path, pub waiting: &'a Path, pub original: FileIdentity }
pub fn move_no_replace(from: &Path, to: &Path) -> Result<(), MoveError>;
pub fn exchange_files(one: &Path, other: &Path) -> Result<(), SwapError>;
pub fn exchange_folders(plan: &FolderSwap<'_>) -> Result<(), io::Error>;
pub fn recover_folder_swap(data: &Path) -> Result<bool, CoreError>;
pub fn is_dataless(found: &fs::Metadata) -> bool;
pub fn free_space(folder: &Path) -> Option<u64>;
pub fn same_volume(a: &Path, b: &Path) -> bool;
pub fn sqlite_temp_dir() -> Option<PathBuf>;
pub fn awake_and_total_ms() -> (Ms, Ms);
```

- [ ] **Step 1: Write the failing tests** (in `crates/core/tests/swap.rs`, `crates/core/tests/go_back.rs`, `crates/core/tests/store.rs`):
  - `move_no_replace_refuses_existing_target` (new): asserts moving onto an existing file or folder returns `MoveError::Taken` and leaves the target intact.
  - `journaled_folder_swap_recovers_from_every_cut_point` (new): simulates kills before step 1, between step 1 (`data -> waiting`) and step 2 (`copy -> data`), and after step 2; asserts `recover_folder_swap` leaves one whole folder every time and never lets `Home::open` begin an empty database.
  - `stopped_hard_at_any_step_there_is_one_whole_data_folder_and_the_next_start_says_which` and `stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which` (`GO_BACK_STOPS=300`, existing tests in `crates/core/tests/go_back.rs`): run the real child process on Windows killed hard across every step of `go_back`, asserting zero deleted work and one whole folder on restart.
  - `only_one_process_holds_the_data_folder_even_after_crash` (new): two processes race to open the same `Home` (one wins, one gets `CantUse::AlreadyOpen`), then the winner is terminated hard and the second process opens cleanly within 1 second.
  - `dataless_placeholder_is_detected_without_reading_it` (new): asserts `is_dataless` sees `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` / `FILE_ATTRIBUTE_OFFLINE` on Windows and `SF_DATALESS` on macOS.
  - `free_space_and_sleep_clock_report_nonzero_values_on_windows` (new): asserts `free_space` returns disk space via `GetDiskFreeSpaceExW` (look up: `GetDiskFreeSpaceExW` user-available free bytes), `sqlite_temp_dir` finds Windows temp dir, and `awake_and_total_ms` is monotonic with `total >= awake`.
- [ ] **Step 2: Run the failing tests** on Windows and macOS/Linux. Confirm failures before implementation.
- [ ] **Step 3: Implement** `crates/core/src/swap.rs`, wire `go_back.rs`, `backup_let_go.rs`, `backups_along.rs`, `room.rs`, `clock.rs`, and `home.rs` through it (closing `store` and `home` before `exchange_folders` on Windows while holding the sibling lock), update `crates/core/src/testing.rs` (`built` handles `.exe` suffix and `stand_in` writes `.cmd` or small Rust stand-in wrappers on Windows so downstream `server`, `non`, and `proof` tests run natively), gate Unix-only test helpers (`chflags`, `/bin/cp`, `/dev/fd`, renaming an open directory where Windows refuses by design), and update `crates/carry-kit/src/main.rs:L135` (`cmd /C` on Windows instead of `sh -c`).
- [ ] **Step 4: Run** `cargo test -p nonlinear-wire -p nonlinear-core -p nonlinear-carrier -p nonlinear-carry-kit --locked` and `GO_BACK_STOPS=300 cargo test -p nonlinear-core --test go_back --locked` on Windows and macOS/Linux. Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "core: pass all core, carrier and kit tests on Windows"`

**Can be tried by itself:** `nonlinear-wire`, `nonlinear-core`, `nonlinear-carrier`, and `nonlinear-carry-kit` build and pass their full suites on Windows, Linux, and macOS.

---

### Task 4: Process trees, shutdown signals, worktree watching, and account locks in `server`

**Files:** Create: `crates/server/src/proc_group.rs` (new), `crates/server/tests/proc_group.rs` (new). Modify: `crates/server/Cargo.toml` (gate `nix` and `rustix` under Unix, add `windows-sys` under Windows), `crates/server/src/{lib,programs,gh,git,watch,work,removed,settings_file,usage/tokens}.rs`, `crates/server/examples/test_copy.rs`, `crates/server/tests/{program,removed,watch}.rs`. Test: `crates/server/tests/proc_group.rs`, `crates/server/tests/removed.rs`, `crates/server/tests/watch.rs`.

**Interfaces.** Consumes: `nonlinear_wire::paths::{file_identity, is_same_path, sync_folder, make_private_dir, find_executable}`. Produces in `crates/server/src/proc_group.rs` (new):
```rust
pub struct ChildTree { /* child handle + optional Job Object on Windows */ }
impl ChildTree {
    pub fn spawn(command: Command, kill_on_drop: bool) -> io::Result<ChildTree>;
    pub fn has_ended(&mut self) -> bool;
    pub fn terminate_graceful(&mut self);
    pub fn kill_all(&mut self) -> Option<i32>;
}
pub fn read_with_limit(out: ChildStdout, err: ChildStderr, most: usize, patience: Duration, stop: &AtomicBool) -> (Vec<u8>, Vec<u8>, bool);
pub fn home_by_account() -> Option<PathBuf>;
pub fn shutdown_signal() -> io::Result<ShutdownSignal>;
pub fn is_local_disk(path: &Path) -> Result<bool, io::Error>;
pub fn watch_room_limit() -> u64;
pub fn read_exact_at(file: &File, buf: &mut [u8], offset: u64) -> io::Result<()>;
```

- [ ] **Step 1: Write the failing tests** (in `crates/server/tests/proc_group.rs`, `crates/server/tests/removed.rs`, `crates/server/tests/watch.rs`):
  - `ending_a_program_ends_its_grandchildren_too` (new): spawns a Rust helper child that spawns a grandchild holding stdout open; drops `ChildTree`; asserts both child and grandchild exit and pipes close within 1 second.
  - `gh_is_not_killed_when_server_exits_early` (new): spawns `ChildTree` with `kill_on_drop = false` and verifies dropping does not terminate a running helper, while `terminate_graceful` ends it after timeout.
  - `removed_account_lock_blocks_removal_while_signing_in` (new): locks the sibling `<folder>.lock` file (never `File::open(folder)`), verifies `removed.rs` refuses removal while held, then succeeds and moves the folder once released.
  - `settings_file_returns_cant_swap_cleanly_when_atomic_swap_unavailable` (new): verifies `settings_file.rs` returns `NotWritten::CantSwap` cleanly on Windows instead of silently overwriting concurrent edits, and leaves the file untouched.
  - `watch_detects_local_edits_and_refuses_remote_drive` (new): verifies `is_local_disk` accepts local NTFS paths, refuses network share paths (`\\server\share`) and mapped network drives, and `Watches` sees file changes in a Windows git worktree without running out of handles.
  - `read_exact_at_reads_tail_without_corrupting_session_reader` (new): verifies `usage/tokens.rs` reads incremental JSONL tails accurately on Windows.
- [ ] **Step 2: Run the failing tests** on Windows and macOS/Linux. Confirm failures before implementation.
- [ ] **Step 3: Implement** `crates/server/src/proc_group.rs`, replace `O_NONBLOCK` reading in `programs.rs` with bounded helper threads, remove `OsStrExt` in `git.rs` and `work.rs` (UTF-8 path encoding with `/` for `git check-ignore`), replace `File::open(&path)` directory lock in `removed.rs` with sibling `.lock` file, wire `shutdown_signal` in `lib.rs` and `test_copy.rs`, and update `Places::found` for Windows (`USERPROFILE`, `find_executable`, `%LOCALAPPDATA%\Nonlinear\bin`, `non.exe`).
- [ ] **Step 4: Run** `cargo test -p nonlinear-server --test proc_group --test removed --test watch --locked` on Windows and macOS/Linux. Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "server: isolate process trees, signals, disk watching and account locks"`

**Can be tried by itself:** Process trees, worktree watching, `git`, `gh`, and account removal run natively on Windows without Unix dependencies.

---

### Task 5: Windows Credential Manager, Mark of the Web, and safe attachment copies

**Files:** Modify: `crates/server/Cargo.toml`, `crates/linear/Cargo.toml`, `crates/server/src/{safe,safe_tests,downloaded,copies,keyring,program}.rs`, `crates/linear/src/key.rs`, `crates/server/tests/{copies,server,window}.rs`. Test: `crates/server/src/safe_tests.rs`, `crates/server/tests/copies.rs`, `crates/server/tests/server.rs`.

**Interfaces.** Consumes: `nonlinear_wire::paths::{harden_private_file, sync_folder, safe_copy_name}`, `crates/server/src/proc_group::home_by_account`. Produces:
- `WinCred` implementing `Safe` in `crates/server/src/safe.rs` (under `#[cfg(target_os = "windows")]`), chosen automatically by `safe_for(&store, &log)` when `store.is_everyday()` and `USERPROFILE` matches `home_by_account()`. `NoSafe::Failed(Option<i32>)` uses a cross-platform error number (`OSStatus` on Mac is already `i32`), and `Display` for `NoSafe` shows Windows Credential Manager wording on Windows.
- `pub fn mark_as_downloaded(file: &File, path: &Path) -> io::Result<()>` in `crates/server/src/downloaded.rs`.
- `crates/linear/src/key.rs` delegates `Keys` to `Arc<dyn Safe>` (removing `apple-native-keyring-store` and `keyring-core` duplication if Owner Decision 4 approves).

- [ ] **Step 1: Write the failing tests** (in `crates/server/src/safe_tests.rs`, `crates/server/tests/copies.rs`, `crates/server/tests/server.rs`):
  - `safe_for_uses_in_memory_when_userprofile_differs_on_windows` (new): asserts an everyday store with a test `USERPROFILE` uses `InMemory` and logs honestly, never touching real Windows Credential Manager.
  - `win_cred_error_mapping_and_blob_limit` (new): asserts Windows credential error codes map to `NoSafe::{Refused, NotThere, Silent, NotDone, Failed}` with plain Windows wording, oversized blobs (above `CRED_MAX_CREDENTIAL_BLOB_SIZE` (look up: exact 2560-byte limit on Windows Credential Manager)) fail cleanly without leaking bytes, and `Secret` is zeroized.
  - `windows_credential_manager_round_trip` (new, `#[ignore]`, manual PC check like `the_real_keychain`): puts, gets, and deletes a marker credential in Windows Credential Manager.
  - `downloaded_copy_carries_zone_identifier_on_windows` (new): asserts `mark_as_downloaded` writes `[ZoneTransfer]\r\nZoneId=3\r\n` to `<path>:Zone.Identifier` on NTFS and refuses a read-only file.
  - `windows_forbidden_attachment_names_open_safely` (new): attaches files named `report:final.txt`, `CON.txt`, `a?b.png`, and `notes.` and asserts `copies.rs` materializes readable, Mark-of-the-Web-tagged files on disk without error while keeping the original name in the database.
  - `keyring_writes_private_keys_with_windows_dacl` (new): asserts `owner.key`, `read.key`, `keys.json`, and `server.json` have owner-only Windows DACLs and survive atomic replacement.
- [ ] **Step 2: Run the failing tests** on Windows and macOS/Linux. Confirm failures before implementation.
- [ ] **Step 3: Implement** `WinCred` in `safe.rs`, `:Zone.Identifier` in `downloaded.rs`, `safe_copy_name` in `copies.rs`, `harden_private_file` + `sync_folder` in `keyring.rs`, and `Safe` wiring in `crates/linear/src/key.rs`.
- [ ] **Step 4: Run** `cargo test -p nonlinear-server -p nonlinear-linear --locked` on Windows and macOS/Linux. Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "server, linear: add Windows Credential Manager, Mark of the Web and safe copy names"`

**Can be tried by itself:** `nonlinear-server --features pages --window-for-tests` starts on Windows, keeps keys safely, serves the full web UI at `http://127.0.0.1:<port>`, and passes the entire `server` and `linear` test suites.

---

### Task 6: `non`, `non mcp`, hooks, and `proof` on Windows (Milestone 1: usable in a browser)

**Files:** Create: `crates/non/src/os.rs` (new), `crates/non/tests/windows_os.rs` (new). Modify: `crates/non/Cargo.toml` (gate `nix`/`rustix` under Unix, add `windows-sys` under Windows), `crates/proof/Cargo.toml`, `crates/wire/src/{shell,hooks}.rs`, `crates/non/src/{run,follow,from_where,once,output,save,hooks}.rs`, `crates/non/tests/{run,hook,mcp,attaching,everyday}.rs`, `crates/proof/tests/{claims_race,crash,restore}.rs`. Test: `crates/non/tests/windows_os.rs`, `crates/non/tests/`, `crates/proof/tests/`.

**Interfaces.** Consumes: `nonlinear_wire::paths::{file_identity, is_same_path, private_file_options, sync_folder, find_executable}`. Produces:
- In `crates/wire/src/shell.rs` and `crates/wire/src/hooks.rs`:
  ```rust
  pub enum ShellKind { Posix, WindowsCmd, PowerShell }
  pub fn quote_for(shell: ShellKind, word: &str) -> String;
  pub fn unquote_for(shell: ShellKind, written: &str) -> Option<String>;
  pub fn hook_command_for(shell: ShellKind, program: AiProgram, non: &str, home: Option<&str>) -> String;
  ```
- In `crates/non/src/os.rs` (new):
  ```rust
  pub fn run_program(command: Command, follow: &Follow, home: &Path) -> io::Result<u8>;
  pub fn spawn_detached(program: &Path, words: &[&str], what: &[u8], out: Stdio, home: &Path) -> io::Result<Child>;
  pub struct ProcessWatch { /* Kqueue / OwnedFd / Windows HANDLE */ }
  impl ProcessWatch {
      pub fn find(pid: u32) -> Option<ProcessWatch>;
      pub fn has_ended_within(&self, most: Duration) -> bool;
  }
  pub fn path_of_open_file(file: &File) -> io::Result<PathBuf>;
  pub fn for_a_protocol() -> io::Result<File>;
  ```

- [ ] **Step 1: Write the failing tests** (in `crates/non/tests/windows_os.rs`, `crates/non/tests/run.rs`, `crates/non/tests/hook.rs`, `crates/non/tests/mcp.rs`, `crates/proof/tests/claims_race.rs`):
  - `non_run_waits_and_companion_detects_exit_on_windows` (new): runs `non.exe run -- <helper>` on Windows, verifies paid API keys are stripped, `follow` detaches without flashing a console window, `non.exe` returns the helper's exact exit code, and `follow` reports `Report::Ended` within 2 seconds of process exit (including after hard kill).
  - `from_where_blocks_data_folder_via_final_path_on_windows` (new): verifies `path_of_open_file` uses `GetFinalPathNameByHandleW` (look up: `GetFinalPathNameByHandleW` prefix stripping and pipe error codes), strips `\\?\`, refuses files inside `NONLINEAR_HOME` or `%LOCALAPPDATA%\Nonlinear` (including through directory junctions), and rejects pipes.
  - `mcp_stdout_guard_redirects_stray_prints_to_stderr_on_windows` (new): verifies `for_a_protocol` keeps JSON-RPC frames clean on stdout while stray writes go to stderr.
  - `windows_hook_commands_round_trip_and_run` (new): verifies `hook_command_for` generates valid commands matching Task 1's observed Windows shell for Claude Code and Codex, `is_hook_command` recognizes `non.exe` with Windows paths and rejects arbitrary commands, and running the command exits 0 even when the server is stopped.
  - `claims_race` (existing test in `crates/proof/tests/claims_race.rs`): runs with real `proof-server.exe` and 200 `proof-non.exe` processes on Windows, proving one winner and 199 exit code 2.
- [ ] **Step 2: Run the failing tests** on Windows and macOS/Linux. Confirm failures before implementation.
- [ ] **Step 3: Implement** `crates/non/src/os.rs`, `wire/src/shell.rs`, `wire/src/hooks.rs`, and wire `non/src/{run,follow,from_where,once,output,save,hooks}.rs` through them. Replace `current_dir("/")` in `follow.rs` with `env::temp_dir()` on Windows so no removable drive is held open, and replace Unix-only test scripts in `non/tests` and `proof/tests` with cross-platform Rust helper invocations.
- [ ] **Step 4: Run** `cargo test --workspace --exclude nonlinear-app --locked` on Windows, Linux, and macOS. Confirm all pass (with `calls_nobody` gated to macOS as on Linux).
- [ ] **Step 5: Commit:** `git commit -m "non, wire, proof: run non, hooks and proofs on Windows (browser milestone)"`

**Can be tried by itself (Milestone 1):** On the owner's real Windows PC, build `web/`, start `nonlinear-server.exe --features pages --window-for-tests` on a test folder, open the printed URL in Microsoft Edge, and run real `non.exe` and `non.exe mcp` commands from a Windows terminal.

---

### Task 7: Windows keyboard shortcuts, wording, and Edge/Chromium browser checks

**Files:** Modify: `web/src/given.ts`, `web/src/keys.ts`, `web/src/keys.test.ts`, `web/src/parts/{button,keys,hanging,lines,popup,question,verdict}.tsx/.ts`, `web/src/screens/{brain/brain,inbox/inbox,issue/activity,issue/in-place,issues/rows,issues/view-search,new/new-issue,project/new,shell/own-keys,shell/bring-back,preferences/general,preferences/look,preferences/tell-me,backups/backups,files/file-page,files/views,crew/account-state,welcome/welcome}.tsx/.ts`, `web/src/theme/fonts.ts`, `crates/server/src/look.rs`, `web/playwright.config.ts`, `web/tests/keys.ts`, `web/tests/nonlinear.ts`. Create: `web/src/platform.ts` (new), `web/tests/windows-keys.spec.ts` (new). Test: `web/src/keys.test.ts`, `web/tests/windows-keys.spec.ts`, `web/tests/look.spec.ts`, `web/tests/texts.spec.ts`.

**Interfaces.** Consumes: `window.givenPlatform?: 'mac' | 'windows' | 'linux'` (new optional one-shot global in `web/src/given.ts`). Produces in `web/src/keys.ts` and `web/src/platform.ts` (new):
```ts
export type Platform = 'mac' | 'windows' | 'linux'
export function currentPlatform(): Platform
export function isPrimaryModifier(event: Pick<KeyboardEvent | MouseEvent, 'metaKey' | 'ctrlKey'>, platform?: Platform): boolean
export function isContextClick(event: Pick<MouseEvent | PointerEvent, 'button' | 'ctrlKey'>, platform?: Platform): boolean
export function isBackOrForward(event: KeyPress, platform?: Platform): 'back' | 'forward' | undefined
export function keyLabel(id: Does, platform?: Platform): string
export const takenWindows: readonly string[]
```
`readKey`, `isKeyFor`, `capsFor`, and `capsOfLine` take an optional `platform = currentPlatform()` parameter (defaulting cleanly so existing Mac callers keep working). `web/src/parts/keys.tsx` and `web/src/parts/button.tsx` format all shortcut caps exclusively through `capsFor` and `capsOfLine`.

- [ ] **Step 1: Write the failing tests** (in `web/src/keys.test.ts`, `web/tests/windows-keys.spec.ts`, `web/tests/look.spec.ts`):
  - `windows_bindings_use_ctrl_and_never_collide_with_takenWindows` (new): asserts on `'windows'` that `Ctrl+K`, `Ctrl+Z`, `Ctrl+A`, `Ctrl+Enter` trigger `command`, `undo`, `select-all`, `send`, `Meta+K` does not, `capsFor('command', 'windows')` is `['Ctrl', 'K']`, and no binding collides with `takenWindows`.
  - `back_forward_and_context_click_match_platform` (new): asserts `Alt+←` / `Alt+→` navigate on `'windows'` (not `⌘[` / `⌘]`), `Ctrl+left-click` toggles row selection and opens links in a new window without tripping the Mac context-menu guard.
  - `every_screen_renders_windows_key_caps_and_wording_without_clipping` (new, in `web/tests/windows-keys.spec.ts`, running in Chromium/Edge): asserts `Ctrl Enter` button caps, `Ctrl K` command menu, "File Explorer", "System font", and "this PC" render cleanly in all three `looks` (light, dark, Lexend at 960 by 640) with `expectWellMade`.
  - `no_raw_metaKey_or_cmd_glyph_outside_keys_ts` (new test in `web/src/keys.test.ts`): scans `web/src/` and fails if any production file outside `keys.ts` and `platform.ts` checks `metaKey` or embeds a literal `⌘`.
- [ ] **Step 2: Run the failing tests** (`npm run check`, `npm test`, `npm run e2e -- windows-keys.spec`). Confirm failures before implementation.
- [ ] **Step 3: Implement** `web/src/platform.ts`, update `web/src/given.ts` and `web/src/keys.ts`, migrate all 21 `metaKey` / `⌘` / `ctrlKey` call sites onto `keys.ts` helpers, replace Mac-only UI strings with platform-aware words from `platform.ts` (keeping `data-font="mac"` CSS attribute value backward-compatible in saved preferences while displaying `"System font"` on Windows and `"Your Mac's own font"` on Mac), verify `-webkit-line-clamp` and `field-sizing: content` behavior in Chromium and Edge (look up: current Chromium/Edge behavior for `-webkit-line-clamp` and `field-sizing: content`), and add a `chromium` project to `web/playwright.config.ts`.
- [ ] **Step 4: Run** `npm run check`, `npm test`, `npm run licenses`, and Playwright against both `webkit` (Mac/Linux) and `chromium` (`look.spec`, `texts.spec`, `windows-keys.spec`, `ways.spec`). Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "web: support Windows keyboard shortcuts, wording and Edge browser tests"`

**Can be tried by itself:** Open the app in Microsoft Edge on Windows (or Chromium on Mac/Linux with `givenPlatform = 'windows'`) and use every shortcut, search, multi-select, and screen with zero Mac labels or key clashes.

---

### Task 8: Windows CI and cross-platform guard scripts

**Files:** Create: `scripts/rust-part.py` (new), `scripts/check-addresses.py` (new). Modify: `.github/workflows/ci.yml`, `.github/workflows/try.yml`, `scripts/rust-part.sh` (thin wrapper calling `python3 scripts/rust-part.py`), `scripts/check-addresses.sh` (thin wrapper calling `python3 scripts/check-addresses.py`), `scripts/test-guards.sh`, `docs/addresses.txt`. Test: `scripts/test-guards.sh`, `python3 scripts/rust-part.py --check`, CI run on a `try/` branch.

**Interfaces.** Consumes: `crates/*/Cargo.toml`, `docs/addresses.txt`. Produces:
- `scripts/rust-part.py <part|--check|--list>` running identically on Linux, macOS, and Windows (handling `.exe` binary paths when calling `scripts/check-addresses.py`).
- `.github/workflows/ci.yml` jobs: `windows` (PR + `main`, selective Windows-sensitive Rust tests + clippy + `check-addresses.py`), `look-windows` (PR + `main`, Playwright Chromium/Edge `look.spec`, `texts.spec`, `windows-keys.spec`), and `windows-all` (on `main` and `try.yml`, full non-app Rust matrix on `windows-latest`).

- [ ] **Step 1: Write the failing checks:**
  - `rust-part.py --check` fails if any non-app crate or integration test file is missing or listed twice, or if `ci.yml` / `try.yml` matrices drift.
  - `check_addresses_catches_unlisted_url_in_windows_exe` (in `scripts/test-guards.sh`): runs `scripts/check-addresses.py` against a synthetic Windows `.exe` file containing an unlisted URL and fails with exit 1, then passes once listed.
- [ ] **Step 2: Implement** `scripts/rust-part.py` and `scripts/check-addresses.py`, point `scripts/rust-part.sh` and `scripts/check-addresses.sh` at them, add any new Windows library URLs found in `.exe` binaries to `docs/addresses.txt` with their reasons, and wire `windows`, `look-windows`, and `windows-all` in `.github/workflows/ci.yml` and `.github/workflows/try.yml`.
- [ ] **Step 3: Run** `scripts/test-guards.sh`, `scripts/check-names.sh`, `scripts/check-private.sh`, and push a `try/` branch to verify all Windows CI jobs go green and finish within their time budgets.
- [ ] **Step 4: Commit:** `git commit -m "ci, scripts: run Windows Rust and Edge checks on GitHub"`

**Can be tried by itself:** Every pull request from this point on automatically tests Rust and Edge layout on GitHub's free Windows runners.

---

### Task 9: Windows desktop app in `crates/app` (WebView2, tray, notices, sign-in, installer)

**Files:** Create: `crates/app/src/platform/mod.rs` (new), `crates/app/src/platform/win.rs` (new), `crates/app/src/win_notices.rs` (new), `crates/app/src/win_link.rs` (new), `crates/app/src/sign_in/{claude,codex,antigravity,github}.ps1` (new), `crates/app/icons/icon.ico` (new, generated by `scripts/make-icons.py`), `scripts/build-windows.ps1` (new), `scripts/test-app-builds.ps1` (new). Move: `crates/app/src/mac.rs` -> `crates/app/src/platform/mac.rs`. Modify: `crates/app/Cargo.toml` (gate `objc2*`/`block2`/`plist`/`rustix` under macOS; add `windows-sys` and `windows` under Windows), `crates/app/build.rs`, `crates/app/whole.rs`, `crates/app/tauri.conf.json`, `crates/app/src/{app,bundle,desk,given,leaving,link,login,menu,note,notices,outside,problem,reasons,reasons_tests,saved,turn,windows,trial}.rs`, `crates/app/tests/{rules,tries,whole}.rs`, `scripts/make-icons.py`, `.github/workflows/ci.yml` (`win-app`, `win-page`). Test: `crates/app/tests/rules.rs`, `crates/app/tests/whole.rs`, `crates/app/tests/tries.rs` (Windows subset), `scripts/test-app-builds.ps1`.

**Interfaces.** Consumes: `nonlinear_server::{Desk, Opened, Places}`, `nonlinear_wire::paths::{sync_folder, everyday_folder}`, `crates/app/src/{notices::Center, outside::Outside, quit::{Answer, Question}, region::Region}`. Produces in `crates/app/src/platform/mod.rs` (new):
```rust
pub fn make_the_list(folder: &Path, made: impl Fn(Result<(), String>) + 'static);
pub fn has_the_list() -> bool;
pub fn close_off(window: &WebviewWindow, log: Log) -> tauri::Result<()>;
pub fn add_the_list(window: &WebviewWindow) -> tauri::Result<()>;
pub fn once_out_of_full_screen(window: &WebviewWindow, work: impl Fn() + 'static) -> tauri::Result<()>;
pub fn region() -> Option<Region>;
pub fn clock_time(at: Ms) -> String;
pub fn show_on_the_icon(waiting: u32);
pub fn to_the_trash(path: &Path) -> Result<PathBuf, String>;
pub fn last_input(log: &Log) -> Duration;
pub fn ask_before_quitting(may_end: impl Fn() -> bool + 'static) -> Result<(), &'static str>;
pub fn quit();
pub fn later(work: impl Fn() + Send + 'static);
pub fn wait(long: Duration);
pub fn ask(question: &Question) -> Option<Answer>;
```
And `windows.rs::key_script` adds `give('givenPlatform', platform)` (`"mac"` or `"windows"`) beside `givenKey` and `givenRegion`, and allows `http://tauri.localhost/` on Windows (look up: exact Tauri 2.13 custom-protocol origin on Windows) for `problem.html` and `licenses.html`.

- [ ] **Step 1: Write the failing tests** (in `crates/app/tests/rules.rs`, `crates/app/tests/whole.rs`, `crates/app/tests/tries.rs`, `crates/app/src/win_link.rs`, `crates/app/src/reasons_tests.rs`):
  - `every_window_goes_through_build_and_no_tauri_commands_exist` (`rules.rs`): passes on Windows too, asserting `unsafe` exists only in the approved platform files.
  - `whole_checks_non_exe_on_windows` (new, in `whole.rs` + `test-app-builds.ps1`): refuses an everyday Windows build missing `binaries/non-x86_64-pc-windows-msvc.exe`, missing `licenses.html`, debug mode, `trial`, or `tauri/devtools`.
  - `win_link_adds_and_removes_user_path_shim_without_touching_others` (new): tests creating the `%LOCALAPPDATA%\Nonlinear\bin\non.cmd` user `PATH` entry, refusing when another `non` is already there, and cleaning up without disturbing other `PATH` entries.
  - `windows_reasons_name_file_explorer_and_ctrl_drag` (new, in `reasons_tests.rs`): asserts `reasons.rs` and `problem.rs` give Windows steps (File Explorer, `Ctrl` while dragging, Recycle Bin, system tray) on Windows and Mac steps on Mac.
  - `a_page_has_no_entrance_to_the_app`, `a_page_cant_call_another_computer`, `a_page_cant_send_anything_out_in_a_name`, `the_page_gets_the_key_once_for_each_load_and_it_works`, `no_frame_gets_the_key` (existing tests in `tries.rs`, extended to Windows): proves WebView2 lockdown holds against the page-to-app bridge, external fetches, link preconnect, DNS prefetch, and WebRTC.
- [ ] **Step 2: Run the failing tests** on Windows. Confirm failures before implementation.
- [ ] **Step 3: Implement:**
  - Move `mac.rs` to `platform/mac.rs` with zero Mac behavior changes.
  - Implement `platform/win.rs` (WebView2 `WebResourceRequested` allowlist + Chromium flags disabling preconnect/DNS-prefetch/WebRTC + disabling `window.chrome.webview` IPC (look up: WebView2 COM lockdown methods and Chromium switches); `IFileOperation` / `SHFileOperationW` Recycle Bin (look up: Win32 Recycle Bin API for folders); `GetLastInputInfo`; `GetUserDefaultGeoName` + `GetTimeFormatEx`; `ITaskbarList3::SetOverlayIcon` taskbar badge (look up: `ITaskbarList3` overlay icon rules); `WM_QUERYENDSESSION` / `CloseRequested` quit hook; `MessageBoxW` / `TaskDialogIndirect` modal alert).
  - Implement `win_notices.rs` (WinRT `ToastNotificationManager` implementing `Center` + `ms-settings:notifications` (look up: Windows notification settings URI and WinRT toast activation), with `NoCenter` fallback when un-installed) and `win_link.rs` (user `PATH` shim for `non.exe`).
  - Add Windows `.ps1` sign-in scripts holding the sibling `.lock` file, update `menu.rs` (no Mac top menu bar on Windows; tray icon uses `icon.ico` without `icon_templated` and shows waiting count in tooltip and menu), update `login.rs` for `tauri-plugin-autostart` Registry check, update `turn.rs` to use `env::temp_dir()`, update `outside.rs` (`explorer.exe` / `tauri-plugin-opener`), update `build.rs` (do not rely on `MACOSX_DEPLOYMENT_TARGET` on Windows), update `scripts/make-icons.py` to output `crates/app/icons/icon.ico` with Pillow (look up: Pillow multi-size ICO export support) and commit `icon.ico`, and write `scripts/build-windows.ps1` (NSIS unsigned installer + license generation + `check-addresses.py` + path-leak check for `C:\Users\`).
  - Add `win-app` and `win-page` jobs to `.github/workflows/ci.yml`.
- [ ] **Step 4: Run** `cargo test --workspace --locked`, `scripts/build-windows.ps1`, `scripts/test-app-builds.ps1`, and Windows `tries` on the real PC and in CI. Confirm all pass.
- [ ] **Step 5: Commit:** `git commit -m "app: build the Windows desktop app with WebView2, tray, notices and installer"`

**Can be tried by itself:** Running `scripts/build-windows.ps1` produces a standalone unsigned Windows installer containing the app, `non.exe`, pages, and full licenses page.

---

### Task 10: Prove it, attack it, and owner's manual checklist on the real Windows PC

**Files:** Create: `docs/security/windows.md` (new), `docs/notes/windows-results.md` (new).

**Interfaces:** Consumes: finished Windows build from Task 9. Produces: security attack report and signed-off real-PC trial results.

- [ ] **Step 1: Automated stress proofs on Windows.** Run `HARD_STOPS=500 CHANCE=2 cargo test -p nonlinear-server --test cut_off every_start --locked`, `GO_BACK_STOPS=300 cargo test -p nonlinear-core --test go_back --locked`, and `cargo test --release -p nonlinear-proof --locked -- --ignored` on Windows. Record timings in `docs/notes/windows-results.md`.
- [ ] **Step 2: Adversarial security attack** by a fresh agent on a test Windows copy: try to read `owner.key` or `nonlinear.db` from a second unprivileged Windows user account; try to leak `givenKey` from a page in WebView2 via `fetch`, `WebSocket`, `preconnect`, `dns-prefetch`, `RTCPeerConnection`, or `window.chrome.webview`; try to write outside the data folder using Windows device names (`CON`, `NUL`), `:Zone.Identifier` or alternate data streams, drive-relative paths (`C:foo`), or junctions (look up: Windows drive-relative path and NTFS alternate data stream injection rules); try to leave an orphaned grandchild process alive after killing a check; try to poison `go_back` recovery via `.going-back-move.json`. Every finding gets a failing test, a fix, and a re-attack, recorded in `docs/security/windows.md`.
- [ ] **Step 3 (owner): Manual checklist on the real Windows PC.** Tick each box once seen on the real PC and copy results into `docs/notes/windows-results.md`:
  - [ ] **Download and first launch:** Download the unsigned Windows installer from a test release. *Should see:* SmartScreen shows "More info" -> "Run anyway" (or, if Smart App Control is on, document that it blocked and run the local source build instead). Installer finishes cleanly and opens one window.
  - [ ] **Board, single instance, and tray:** Create an issue, close the window with the X button, launch Nonlinear a second time from Start Menu. *Should see:* App stays alive in the system tray when X is clicked; second launch brings the existing window forward instead of opening a second copy; clicking "Quit Nonlinear" in the tray closes cleanly and the issue is still there on restart.
  - [ ] **Windows shortcuts:** Press `Ctrl+K`, `Ctrl+Z`, `Ctrl+Enter`, `Ctrl+F`, `Alt+←`, `Alt+→`, `Ctrl+click` on a row and on a link. *Should see:* Every shortcut works inside Nonlinear without triggering Edge's address bar or full-page reload; button caps show `Ctrl Enter` with nothing clipped at 960 by 640 in Lexend.
  - [ ] **Attachments and Mark of the Web:** Attach a PDF, an image, and a `.bat` or `.txt` file with `:` or trailing `.` in its name. Click Open, Show in File Explorer, and Save As (trying Nonlinear's own folder first). *Should see:* File Explorer selects the file; Save As refuses Nonlinear's own folder; saved copy carries `Zone.Identifier` and Windows warns before running a script.
  - [ ] **Backup and going back:** Make a backup, edit an issue, and go back to the backup. *Should see:* Restored board matches the backup; old data sits untouched in `"Nonlinear before <day>"` beside the data folder.
  - [ ] **Real AI program and hooks:** Put `non.exe` on `PATH` from the app menu, run `non run -- claude ...` or `codex ...`, add hooks from Crew and accounts, edit a file in a watched worktree, sign in to a second account in its own folder, then remove that account. *Should see:* Hooks fire and show a recent sign of life; worktree edits refresh the claim; sign-in opens a Windows terminal; removed account folder moves to the Windows Recycle Bin (never deleted).
  - [ ] **Windows Credential Manager:** Save one test API or Linear key in an everyday test profile, reboot the PC, read it back, then remove it. *Should see:* Entry appears under Windows Credential Manager (Generic Credentials), survives reboot, is absent from database/logs/backups, and disappears on removal.
  - [ ] **PC sleep:** Hold an active claim, put the Windows PC to sleep for at least 3 minutes, wake it. *Should see:* Claim is still active with refreshed time and history notes the sleep gap.
  - [ ] **Notifications and Focus Assist:** Trigger a Waiting on you question while Nonlinear is in the background. *Should see:* Native Windows toast banner appears with only the safe summary; clicking it brings Nonlinear to the front on that issue; taskbar shows waiting count; turning on Focus Assist quiets banners.
  - [ ] **Start at sign-in:** Turn "Start when I sign in" on, sign out of Windows and sign back in, then turn it off. *Should see:* Nonlinear starts quietly in the system tray with no window stealing focus; turning it off stops it next sign-in.
  - [ ] **Accessibility:** Walk through list, issue page, and settings with keyboard alone and with Windows Narrator or NVDA (look up: Windows Narrator and NVDA compatibility with WebView2 accessibility). *Should see:* Every control is reachable, readable, and announced accurately.
- [ ] **Step 4:** Commit: `git commit -m "docs: record Windows security attack and real-PC trial results"`

**Can be tried by itself:** Every automated proof, adversarial check, and real-PC tick box is verified and written down before announcing Windows support.

---

## Read for this plan, on 2026-12-29

Written without network access, from the repository alone. Every external Windows, Edge, WebView2, Win32, WinRT, GitHub runner, signing, Store, and AI-program Windows behavior is marked `(look up)` above and must be verified against official documentation before its task starts.

- `AGENTS.md`, `Cargo.toml`, `crates/*/Cargo.toml`, `web/package.json`, `web/playwright.config.ts`, `.github/workflows/{ci,try}.yml`, `docs/addresses.txt`
- `docs/superpowers/specs/2026-12-24-nonlinear-design.md` (parts 2.1, 2.13, 2.14, 2.15)
- `docs/superpowers/plans/{README,2026-12-27-openrouter-and-other-services,2026-12-27-where-work-is-saved,2026-12-27-where-it-runs,2026-12-27-stage-13-for-everybody}.md`
- `docs/notes/{hooks-trial,window-trial}.md`
- Source audit across all 484 `.rs` files in `crates/`, all 9 scripts in `scripts/`, and all 331 production non-wire files in `web/src/`
