# Online copy

A single Cloudflare Worker uses one SQLite Durable Object to support `carry/1` boxes (`box`, `app`, `wait`).
It doesn't support logs, lines or rooms. `about` omits them and `carry-kit` reports them as "not looked at". Use `after` to read messages.

Cloudflare can put an idle object to sleep without warning after about ten seconds. The object saves its counts every 100 calls (up to 1,000 such saves a day). Otherwise, it stays awake for up to a minute to save the counts. Calls from the home alone don’t keep it awake, so it may lose those counts if it sleeps before the next save. It also stays awake for the 30 seconds a look remains valid.

The Worker rejects invalid paths, missing or malformed keys and incorrect home keys. These requests don't wake the object or count toward `strangers`. Set `MAC_DOOR` to the SHA-256 fingerprint of the home’s key. If you use the key itself, even the home receives a 404.

## Tests

```sh
npm run types
npm test
```

## Run the kit against wrangler dev

Run `online/test/kit.sh` from the repository root, or start `wrangler dev` and run `carry-kit` manually.

```sh
(cd online && npx wrangler dev --local --ip 127.0.0.1 --port 8787 --var "MAC_DOOR:$FINGERPRINT")
CARRY_KIT_HOME="$KEY" cargo run -p nonlinear-carry-kit -- http://127.0.0.1:8787
```
