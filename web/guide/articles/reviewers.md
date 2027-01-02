---
title: Choose reviewers before a pull request
chapter: Working with agents
related: [team-proof, proof, team-github]
words: [reviewers, commit, skip once, findings, out of plan, binary files, GitHub]
files: [web/src/screens/team/reviewers.tsx, web/src/screens/team/proof.tsx, web/src/screens/issue/commit-reviews.tsx, web/src/screens/issue/git.tsx, crates/core/src/reviews.rs, crates/wire/src/reviews.rs, web/tests/real-teams.spec.ts]
gallery: []
tip: { rule: reviewers, says: "Nonlinear can have other models review each pull request first.", setting: team-review-first }
checked: 2027-01-02 8f53095ee9
tried: not yet
---
You can ask other agents or models to check a commit before the writer opens or updates a pull request. A commit is a saved version of the code. The writer can’t review their own work.

## Steps

1. Open `screen:/team/:team/settings/reviews`. Under **Review before pull requests**, choose **Whole team** or a project. Turn on `button:Review before pull requests`. A project follows the team until you change it here. Choose `button:Use team settings` to go back.
2. Set **Number of reviews**. It starts at one. Pick **2**, **3** or `button:Custom…` for more. Each reviewer counts once per commit.
3. Choose `button:Add reviewer…`. Pick an agent, a model or **Any agent on shift** for an account. Reviewers receive the change, the issue and its requirements. Check the price before choosing a paid key. Each review can cost money. Click `button:Add reviewer`.
4. Add enough reviewers for the number you chose. Drag them into the order you want. Leave **Use the next available reviewer** on to try the next one if an account runs out.
5. Once the writer requests a review, open the issue and find **Review before pull requests**. Check the commit and the review count. Reviewers point out problems without editing the code. The writer answers each finding. The same reviewer checks the answers.
6. Look for **Files reviewers couldn’t read** and **Protected files**. Check those files yourself. If you see **No files are left to review**, check the whole change yourself.

## Good to know

If an account runs out and the switch is off, the review waits. It also waits if nobody else is available. Check **Unavailable reviewers**. Choose `button:Ask again` when someone is available. If a reviewer drops out while checking answers, the findings stay open.

To let this commit through, choose `button:Skip remaining reviews…`. Check the commit and omitted files, then confirm. This sends nothing to GitHub. The pull request will say you skipped reviews. A new commit needs its own reviews.
