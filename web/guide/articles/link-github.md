---
title: Link a team to GitHub
chapter: Working with agents
words: [github, gh, repository, repo, pull request, unlink, connect]
files: [web/src/screens/team/live.tsx, web/src/screens/team/github.tsx, crates/server/src/gh.rs]
gallery: [TeamGitHub]
checked: 2026-12-31 e4364e1540
tried: not yet
---
Connect GitHub `word:repository|repositories` to a team so Nonlinear watches `word:pull request|pull requests`. A pull request that counts and finishes an issue can move it to **In review**, then **Needs a check** or **Done**.

## Steps

1. Open `screen:/team/:team/settings/github` (press the team name at the top left, choose `button:Team settings`, then press the **GitHub** tab).
2. If GitHub’s free command-line program (`gh`) is not installed yet, press `button:Open cli.github.com` to install it, then return and press `button:Check again`.
3. If `gh` is not signed in yet, press `button:Sign in…`. Complete GitHub’s sign-in in Terminal; this page updates automatically once you are signed in.
4. Press `button:Add a repository` to list your GitHub repositories (use the search box at the top to filter by name).
5. Select each repository that belongs to this team. Choose `button:Link` followed by the number of repositories. The button says `button:Link them` until you select one.
6. To stop watching a repository later, press `button:Unlink` on its row (or `button:Unlink` if GitHub no longer finds it).

## Good to know

- Nonlinear matches a pull request to an issue when its ID (such as `APP-21`) appears in the `word:branch` name, the pull request title, or after **Fixes** in the pull request description. Pull requests already closed before linking do not count.
- Unlinking happens immediately without a confirmation dialog. Both linking and unlinking can be undone with `key:undo`.
- Linking a repository lets Nonlinear read its status through `gh`. It doesn’t open or merge a pull request. [GitHub settings](guide:team-github) control who may merge through `non:merge`.
- If a repository was renamed or deleted on GitHub, press `button:Choose again…` to link the new name or `button:Unlink` to remove the old entry; your issues stay as they are.
