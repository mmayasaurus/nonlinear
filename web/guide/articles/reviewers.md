---
title: Choose reviewers before a pull request
chapter: Working with agents
related: [team-proof, proof, team-github]
words: [reviewers, effort, number of reviews, same model twice, commit, skip once, findings, out of plan, binary files, GitHub]
files: [web/src/screens/team/reviewers.tsx, web/src/screens/team/proof.tsx, web/src/store/review-numbers.ts, web/src/screens/issue/commit-reviews.tsx, web/src/screens/issue/git.tsx, crates/core/src/reviews.rs, crates/wire/src/reviews.rs, web/tests/real-teams.spec.ts]
gallery: []
checked: 2027-01-02 e84405360f
tried: not yet
---
Agents or models can check a commit before the writer opens or updates a pull request. Writers can’t review their own work.

## Steps

1. Open `screen:/team/:team/settings/reviews`. Under **Review before pull requests**, choose **Whole team** or a project. Turn on `button:Review before pull requests`.
2. Set **Number of reviews**. Pick **1**, **2**, **3** or `button:Custom…`. Nonlinear counts from the top. Each line says when it’s used.
3. Choose `button:Add reviewer…`. Pick an agent, a model or **Any agent on shift** for an account. Check the price before choosing a paid key. Each line can cost money once per commit. Checking an explanation without a new commit can cost extra once per line. Click `button:Add reviewer`.
4. Drag to reorder reviewers. You can add a model twice and choose **Effort** per line. Each model starts a new chat with the latest fixes. An agent on the same shift may remember the first review.
5. By default, **Skip the AI that wrote it** tries another company first. If nobody else is available, a reviewer from the same company can read it. Turn the switch off and back on to require another company. Leave **Use the next available reviewer** on to try the next one if an account runs out.
6. On the issue, **Review before pull requests** shows who found problems, who’s fixing them and who comes next. The same reviewer checks the answers.
7. Look for **Files reviewers couldn’t read** and **Protected files**. Check those files yourself.

## Good to know

- **Reads only** means a reviewer can’t run anything. **Any agent on shift** needs an agent of that account to be working. An agent keeps the effort set in its own program.
- If nobody can review a commit, you’ll see it in `screen:/waiting`. Open the issue and choose `button:Ask again` when someone is available.
- To let this commit through, choose `button:Skip remaining reviews…`. Check the commit and omitted files, then confirm. This sends nothing to GitHub. The pull request will say you skipped reviews. A new commit needs its own reviews.
- To give a project or a type of work another number of reviews, or none, see [Say who checks](guide:say-who-checks).
