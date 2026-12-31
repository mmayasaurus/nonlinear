---
title: "Settings of a team: GitHub"
chapter: Working with agents
screens: [/team/:team/settings/github]
does: [link-github]
related: [team-settings, team-proof, inbox]
words: [repositories, pull requests, gh, git, sync, integration]
files: [web/src/screens/team/live.tsx, web/src/screens/team/github.tsx, crates/server/src/gh.rs, web/src/screens/issue/git.tsx, web/src/screens/team/git-settings.tsx, web/src/screens/team/wait-hours.tsx]
gallery: [TeamGitHub, MergeWho]
checked: 2026-12-31 e4364e1540
tried: not yet
---
This screen links a team to one or more GitHub `word:repository|repositories` through GitHub’s free command-line program (`gh`). Nonlinear checks linked repositories for `word:pull request|pull requests` and can move the issues they finish.

## Good to know

- Nonlinear matches a pull request to an issue by its ID (such as `APP-21`) in the `word:branch` name, in the title, or after **Fixes** in the pull request description.
- Choose `button:Merging` to set who may merge, whether to keep each commit or combine them, and what to do if the repository has no checks. If you choose **That agent, after my yes**, approve the commit on the issue. Agents using `non:merge` have to follow these rules. The rules can’t prevent anyone from merging directly on GitHub.
- Under **More options** in Merging, choose when issues move. A late check can finish an issue for 24 hours, or for the time you set. A new claim or a decision by hand takes priority.
- Open `button:Settings` beside a repository to choose whose pull requests count. To trust an author, open their pull request on the issue. To stop trusting them, choose `button:Stop trusting` in the repository settings.
- In public repositories, anyone can read the branch name and pull request title. Keep **Only the number** selected to leave the issue title out of names that Nonlinear suggests.
- The branch stays on GitHub after a merge. Under **More options** for that repository, choose **Goes** to remove unused branches that Nonlinear made. The branch and folder stay on your Mac.
- Use `button:Add a folder…` to check a copy on this Mac under `screen:/crew/worktrees`. Choosing `button:Stop checking` leaves the folder and its files in place.
- When a pull request counts and finishes an issue, opening it can move the issue to **In review**. After the merge, the checks, requirements and team’s proof rules decide between **Done** and **Needs a check**.
- If a repository is renamed or deleted on GitHub, its row flags that GitHub no longer knows it while keeping your issues intact.
- A test copy of Nonlinear never contacts GitHub.
