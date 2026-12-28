# Hosting Nonlinear

Nonlinear runs on your Mac. Nothing in it needs an account, a server, or a key
that belongs to the people who make Nonlinear.

Guides for reaching Nonlinear from your phone or sharing with other people
(over your own Cloudflare account, your own Supabase project, a server of your
own, or straight to your Mac) are planned and will be added here as those ways
are built.

## What hangs on the makers

Today, nothing in a running Nonlinear calls a service of the makers. With
nothing set up, the server and `non` talk only to `127.0.0.1` on this Mac.

What Nonlinear can reach today, only when you choose it:

- **GitHub (read-only):** if you have GitHub's own `gh` command installed and
  signed in, the app asks `gh` for pull requests and repositories on
  `github.com`. Nobody asks `gh` until you link a repository or open the page
  about GitHub. After that each linked repository is looked at about once a
  minute.
- **Your own AI programs:** when you check accounts, sign in from the app, or
  start work with `non run`, Nonlinear starts your local `claude`, `codex`, or
  `agy` command (with paid API keys taken out of its environment). Those
  programs talk to their own services.
- **Links you click:** pressing a link in the window (such as a GitHub pull
  request or a setup guide) opens it in your browser.

How much of your AI plans is used is read from the session files those programs
already keep on this Mac, with no network call.

Web addresses in the built programs are listed with their reason in
[addresses.txt](addresses.txt), and a check looks for new ones. What it can't
see stands at the top of `scripts/check-addresses.sh`.

The table below lists every piece that hangs on the makers now or is planned to
later, and how to work without it. Everything marked "planned" is not built
yet.

| What | Why it hangs on the makers | The way around it |
|---|---|---|
| **The download and new versions** *(planned)* | Releases and update checks are planned to live at GitHub, in this project's account. There is nothing to download yet, and no update check runs today. | Build Nonlinear from source yourself (the only way today). Pointing updates to another address with its own signing key is planned. |
| **Apple's signature** *(planned)* | Official downloads are planned to be signed with the makers' Apple membership. Today `scripts/build-app.sh` gives the app a local self-signature (ad hoc) that needs no membership. | Your own build opens on your Mac without a membership today. Signing with your own membership is planned. |
| **The small public file for signing in at some services** *(planned)* | Some services ask for a public file naming the app. One small file is planned at a project address. | Enter your own app ID, or the address of your own file *(planned)*. |
| **"Sign in with ChatGPT"** *(planned, if built)* | Someone has to register an app there if this sign-in is built. | Use your own registration *(planned)*. |
| **Where a report of trouble goes** *(planned)* | Problem reports are planned to point to this project's page at GitHub. Nothing is ever sent by itself. | Point reports to another address *(planned)*. |
| **The contact in push notices to Apple, and the name given to services** *(planned)* | Push notices to an iPhone and requests to outside services are planned to carry this project's public address. | Change it in a line under "More options" *(planned)*. |
| **The container for a server of your own** *(planned)* | A published container image is planned in this project's list at GitHub. Today the carrier (the small relay program that will move encrypted updates between devices) runs only in memory on this Mac. | Build the container from the source in one step *(planned)*. |
