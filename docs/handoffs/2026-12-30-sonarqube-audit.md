# Handoff: SonarQube audit, 2026-12-30

## What was asked

Use the SonarQube plugin's skills to audit the existing code, and write down each issue worth fixing
with a recommended fix.

## What was done

- The result is [docs/notes/sonarqube-audit.md](../notes/sonarqube-audit.md). **No code was changed.**
- The project's SonarQube Cloud page (analyzed automatically from GitHub) shows 12,634 issues. All of
  them were read through its public API: 10,404 are in `docs/` (mostly `docs/mockups/`), 2,159 are
  about style, and 71 are called bugs or holes.
- As a check, a free SonarQube Community Build 26.10 ran in a throwaway container in the cloud session,
  with the plugin's `sonar` command (sonarqube-cli 1.15) signed in to it. That container is gone with
  the session, and nothing of it is in the repository.
- Every bug and hole, and the risky kinds of the rest, were read by hand. The four slow regular
  expressions were timed, and their rewrites checked against the old ones on 200,000 random strings.

## What was found

Five things are worth a change, none urgent:

1. Four regular expressions freeze the window on a very long paste. Drop-in rewrites are in the note,
   proved to give the same results.
2. Label groups in "Group by" are sorted with capitals first. Use `localeCompare`.
3. A tooltip handler in `web/src/parts/off.tsx:100` probably does nothing. It needs a try in the gallery.
4. `npx` in `.github/workflows/ci.yml` could download a program if a name were missing. Use `npx --no`.
5. One line in `web/src/gallery/phone.tsx:351` reads as if it were all one `if`.

Everything else was read and found to be style, on purpose, or a false alarm. The note says why for
each rule.

## What is open, for the owner to decide

- **Whether to fix the five.** Each is small. 1, 2, 4 and 5 can be done without trying anything by
  hand. 3 needs a look in the gallery first.
- **Whether to add `.sonarcloud.properties`** (the text is in the note) to leave `docs/` out of
  SonarQube Cloud. That takes about 10,400 issues off the page.
- **Whether to make a quality profile of your own** on SonarQube Cloud without the rules of taste.
  Only the owner can do that, on the page.

## Things to know next time

- The plugin's skills read results from a SonarQube server. They don't analyze by themselves. In a
  cloud session there is no keychain, so `sonar` takes `SONARQUBE_CLI_TOKEN` and
  `SONARQUBE_CLI_SERVER` (or `SONARQUBE_CLI_ORG` for Cloud) from the environment instead.
- SonarQube Community Build 26.11 and later has no Rust analyzer built in. 26.10 is the last that has.
- SonarQube Cloud's public API answers without a sign-in for a public project, but it gives at most
  10,000 issues per search, so ask by type.
