---
title: Link a team to GitHub
chapter: Working with agents
words: [github, gh, repository, repo, pull request, unlink, connect]
files: [web/src/screens/team/live.tsx, web/src/screens/team/github.tsx, crates/server/src/gh.rs]
gallery: [TeamGitHub]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Connect GitHub `word:repository|repositories` to a team so Nonlinear watches `word:pull request|pull requests` once a minute. Ready (non-draft) pull requests move matching issues to **In review**, and merging into the default branch moves them to **Needs a check** or **Done**.

## Steps

1. Open `screen:/team/:team/settings/github` (press the team name at the top left, choose `button:Settings of this team`, then press the **GitHub** tab).
2. If GitHub’s free command-line program (`gh`) is not installed yet, press `button:Open cli.github.com` to install it, then return and press `button:Look again`.
3. If `gh` is not signed in yet, press `button:Sign in…`. Complete GitHub’s sign-in in Terminal; this page updates automatically once you are signed in.
4. Press `button:Add a repository` to list your GitHub repositories (use the search box at the top to filter by name).
5. Tick each repository that belongs to this team and press `button:Link` (shows `button:Link them` before you tick any, then `button:Link 1 repository` / `button:Link 3 repositories`, or `button:Link 1 more` when some are already linked).
6. To stop watching a repository later, press `button:Unlink` on its row (or `button:Unlink it` if GitHub no longer finds it).

## Good to know

- Nonlinear matches a pull request to an issue when its ID (such as `APP-21`) appears in the `word:branch` name, the pull request title, or after **Fixes** in the pull request description. Pull requests already closed before linking do not count.
- Unlinking happens immediately without a confirmation dialog. Both linking and unlinking can be undone with `key:undo`.
- Nonlinear only reads repository status through `gh` and never modifies GitHub or stores your GitHub password.
- If a repository was renamed or deleted on GitHub, press `button:Choose again…` to link the new name or `button:Unlink it` to remove the old entry; your issues stay as they are.
