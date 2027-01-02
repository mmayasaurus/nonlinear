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
Choose who reviews each commit before a pull request opens or changes. Writers can’t review their own work.

## Steps

1. Open `screen:/team/:team/settings/reviews`. Choose **Whole team** or a project. Turn on `button:Require a review before opening a pull request`. Choose `button:Use team settings` to undo a project’s own settings.
2. Set **Number of reviews**. Nonlinear assigns reviews from the top of the list. Each reviewer’s role appears beside their name, such as **1st review** or **Only if an earlier reviewer is unavailable**.
3. Choose `button:Add reviewer…`. Pick an agent, a model or **Any agent on shift**. Check the price. Each paid reviewer can charge once per list entry per commit. Checking an explanation can cost extra once per entry. Click `button:Add reviewer`.
4. Drag to reorder reviewers. You can add a model twice. Each model review starts fresh and includes fixes from the previous review. An agent on the same shift may remember the first review. To adjust a model’s reasoning effort, choose **Effort** beside its name.
5. **Skip the AI that wrote it** prefers another company’s model by default. If none is available, a model from the same company can review. Turn the switch off and back on to require another company. Leave **Use the next available reviewer** on to try the next reviewer if an account reaches its plan limit.
6. Open **Review before pull requests** on the issue. It shows how many problems each reviewer found, who’s fixing them and who reviews next. Each reviewer checks the responses to their own findings.
7. Look for **Files reviewers couldn’t read** and **Protected files**. Check those files yourself.

## Good to know

- **Read-only** means the reviewer can’t run commands. **Any agent on shift** requires an agent using that account to be on shift. Agents use the effort setting in their own program.
- If no reviewer is available, check `screen:/waiting`. Open the issue and choose `button:Ask again` when someone is available.
- To skip reviews for this commit, choose `button:Skip remaining reviews…`. Check the commit and omitted files, then confirm. This sends nothing to GitHub. The pull request will say you skipped reviews. A new commit needs its own reviews.
- To require a different number of reviews or no reviews for a project or type of work, see [Say who checks](guide:say-who-checks).
