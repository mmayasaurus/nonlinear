# Online copy

One Cloudflare Worker with one SQLite Durable Object, speaking `carry/1` for boxes (`box`, `app`, `wait`).
It has no logs, lines or rooms. `about` doesn't name them, `carry-kit` says "not looked at" for
them, and whoever reads asks with `after` instead.

Cloudflare lets an idle object sleep after about ten seconds and says nothing before. So the object
saves its counts after every 100 calls (1,000 times a day at most), and else stays awake for up to
a minute until they are saved. It also stays awake for the 30 seconds in which a look counts.

## Tests

```sh
npm run types
npm test
```

## Run the kit against wrangler dev

Run `online/test/kit.sh` from the repository root, or start `wrangler dev` and run `carry-kit` by hand:

```sh
(cd online && npx wrangler dev --local --ip 127.0.0.1 --port 8787 --var "MAC_DOOR:$FINGERPRINT")
CARRY_KIT_HOME="$KEY" cargo run -p nonlinear-carry-kit -- http://127.0.0.1:8787
```
