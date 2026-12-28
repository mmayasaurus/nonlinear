# A carrier for Nonlinear: `carry/1`

A **carrier** is a small program at some address. It takes in sealed pieces from one side and hands
them to the other, for example from somebody's Mac to their phone. It can read none of them. This
page is all that you need to write one, in any language. Then let the kit try it:

```sh
cargo run -p nonlinear-carry-kit -- key          # a key for the home, and its fingerprint
```

**To try the Rust carrier**, save the fingerprint alone on a line in a file called `homes`.
Set `KEY` to the key in the shell where you run the kit. In a second shell run

```sh
CARRIER_HOMES=homes CARRIER_PORT=8080 cargo run -p nonlinear-carrier
```

`CARRIER_HOMES` can name a file with several fingerprints, one per line. With no `CARRIER_PORT`
or with 0, the system picks a port. The program prints the address. It listens on 127.0.0.1
and forgets everything when it stops. Set `CARRIER_APP` to the folder with the phone's app to
hand it out too.

Then run the kit in the first shell. Use the address the carrier printed.

```sh
CARRY_KIT_HOME="$KEY" cargo run -p nonlinear-carry-kit -- http://127.0.0.1:8080
```

It passes when each line says "ok" or "not looked at". What it doesn't look at isn't promised. It
looks at more if you tell it more: `--again <command>` stops your carrier hard and starts it again,
`--app <folder>` has the files that you hand out, and `--use-up-the-day` lets it use up what is
left of a day. Use a test home with empty boxes. The kit opens places and closes them again.
One stays closed with a last frame for up to a minute.

The kit samples delays like 50 ms and checks that a last frame stays for more than five seconds.
It can't rule out smaller differences or wait for weeks. It doesn't check logs or fill
all of `stored`. It skips limits too large to try, and tests pages with HTTP requests.
Some checks need room for several frames at once. The kit says when it leaves them out.

## The words

- **Home:** the Nonlinear that has the board. It alone opens and closes places.
- **Place:** where pieces lie. This page has one kind, the **box**. A box is between the home and
  the few who have a door to it, usually one phone.
- **Frame:** one sealed piece with a small open head. A carrier keeps and gives it byte for byte as
  it came.
- **Door key:** 32 random bytes, written as 64 letters from `0-9a-f`. It lets somebody put frames
  into a place or take them out. It opens no text.
- **Fingerprint:** the SHA-256 of those 64 letters as text (not of the 32 bytes), again as 64
  letters. In a shell: `printf %s "$KEY" | shasum -a 256`.
- **Mark:** a series and a number, such as `1798000000000` and `17`. The series counts first.

A name of a place looks like a key: 64 random letters from `0-9a-f`. Every moment is a number of
milliseconds since 1970, UTC. `null` for a limit or an end means that there is none, or none that
you know of. Never write 0 for that. Every number is at most 2^53 - 1. **Pass over any field that
you don't know, also in a query.**

**The home's own key.** It is for the calls marked "home". It opens a door only if its fingerprint
is also in that door list. Whoever sets up the carrier gives it the fingerprint of the home's key, before it starts. There must be no
moment in which the first caller becomes the home. If the carrier serves several homes, each sees
and changes only its own places.

## What every answer has

- The header `nonlinear: 1`: the versions of `carry` that you speak. With several: `nonlinear: 1, 2`.
  Without it, Nonlinear takes the answer for something else that sits at that address.
- The header `cache-control: no-store`.

(Neither is needed on the files of the phone's app, see "The part `app`".)

Use `application/json` for JSON answers and `application/octet-stream` for bundles.
Read the body before every refusal, including 400, 404, 413, 429 and 507. Throw away what
remains, up to the largest body allowed (four times `piece` plus 1,048,576 bytes). Beyond that
the connection may close. Otherwise the sender might never hear the refusal.

**The key** comes in the header `Authorization: Bearer <64 letters>`, never in an address.

**The 404 that everybody gets.** Its body is empty. It is the answer to: no key, a wrong key, the
key of another place, a key that may not do this, a place that isn't there, an address or a method
that isn't on this page, a name or a number of the wrong shape. All of them are the same, byte for byte, headers
too. (Only `date` may differ, and what a program in front of yours adds to every answer.) Look at
the shape first, then at the key, and only then at anything else, so that a stranger costs little
and stores nothing.

**Other refusals** go only to somebody whose key fits. They have a small JSON body:

| Status | Body | When |
|---|---|---|
| 400 | `{"why":"…"}` | The key fits, but the question doesn't. A short sentence in plain English |
| 413 | `{"most":614400}` | Too big. `most` is how many bytes may come |
| 429 | `{"until":1798416000000}` | The day or the month is used up. It ends then. Leave `until` out if you don't know |
| 507 | `{}` | Nothing more fits |

## A frame

```
2 bytes: length of the head, higher byte first | the head, JSON | the rest, sealed
```

```json
{"v":1,"mailbox":"<name of the place>","way":"to_mac","series":0,"n":7,"piece":[1,1],"fresh":false}
```

- `v` is 1. The head has at most 1000 bytes. It can hold more fields. Keep them with the frame.
- `mailbox`: the place that it belongs to.
- `way`: `to_phone` goes from the home to those at the doors. `to_mac` goes to the home. `to_all` is
  for a log, and a box refuses it.
- `series` (0 or more) and `n` (1 or more) are its mark. In a place, two frames that go the same way
  never have the same mark.
- `piece`: `[2, 5]` is the second piece of five. All pieces of one whole have the same `series`, and
  each has its own `n`, one higher than the one before. So `n` is never lower than the first number
  in `piece`. A whole has at most 65,535 pieces.
- `fresh`: explained at "Exchange".

All seven fields are required, including `fresh` and `piece`. Each may occur only once.
Write whole numbers as digits alone. For a whole number written another way, such as
`"n": 7.0`, a carrier may take it or answer 400. The Rust carrier answers 400.
A frame that isn't like that is refused with 400. **Don't judge the order.** Numbers may be missing
or come late, and that is for the two sides to sort out. Never write down, answer or guess what
kind of piece it was.

## Several frames in one body

Wherever this page says **bundle**, the body is a row of parts, each with 4 bytes before it that say
how long it is, the highest byte first. The first part is JSON. Each part after it is one frame.

```
4 bytes | JSON | 4 bytes | frame | 4 bytes | frame …
```

All frames in one bundle together have at most four times `piece` bytes, so a carrier never has to
hold more than that at once. There are at most 4,096 frames, even empty ones, or fewer if
`limits.frames` says so. Count the first part and all the lengths together up to 1,048,576 bytes
in an exchange request. Nonlinear reads no answer longer than 64 MiB.

## The calls

### `GET /v1/about`

With the home's key, or with the key of any door. The answer is JSON:

```json
{ "speaks": [1], "program": "my-carrier", "version": "0.1",
  "parts": ["box", "wait"], "requests_today": { "<place>": 17 },
  "limits": { "piece": 614400, "frames": 4096, "waiting": 6291456, "places": 1000, "lines": null, "stored": null,
    "allowance": [{ "of": "requests", "most": 100000, "used": 1200, "ends_at": 1798416000000 }] } }
```

- `parts`: `box` has to be there. `wait` and `app` are explained below. `log`, `line` and `room` come
  in a later version of this page, so leave them out.
- `piece`: the most bytes of one frame, head and all. `waiting`: the most bytes of mail to the home
  that may wait in one place. Frames to the phone count only towards `stored`.
  `places` counts all places of one home, even closed places with a last frame. `lines`: open lines, `null`
  for now. `stored`: the most bytes of everything of one home.
- `allowance`: what a day or a month has, if it has an end. `of` is `requests`, `rows`, `messages` or
  `out` (bytes that go out). `used` is `null` if you don't know. Without an allowance,
  send an empty list (`"allowance": []`), never `null`.

Count a day from midnight UTC for the whole carrier. One door can use it
up for everybody. Only the home sees `requests_today`, one count per place of its own.
A missing place or field means zero. Count calls through each door, including a door's
`about` at every place where the key fits. The home's calls count towards the day too.
If the home's key is also a door key, its `about` needn't count at the place.
The Rust carrier counts it for the home alone.
Strangers don't count.

Once the day runs out, wait until it ends. But where you can, still let the home call
`about`, `PUT` and `DELETE` and count them as usual. That way it can find the busy place
and shut the door. The Rust carrier does this. The kit doesn't ask for it.

**Keep to what you name.** Nonlinear cuts its pieces and sets its pace by these numbers.

### `PUT /v1/place/{place}` (home)

```json
{ "kind": "box", "until": null, "app_at": null,
  "doors": [{ "hash": "<fingerprint>", "may": "both", "most": null }] }
```

Opens the place, or makes one that is there exactly like this. **Whoever isn't among `doors` is out
from the next call on,** and a request of theirs that waits ends with the 404. The answer is 204.
Keep all waiting frames and marks. The body has at most 1,048,576 bytes. Within that there is
no limit on doors. An empty list, the home's fingerprint and repeated fingerprints are allowed.
Any matching permission counts. Omitted `until` and `app_at` mean `null`.

- `may` is `take`, `put` or `both`. `most` is for open lines. Pass over it.
- `until`: the place goes by itself at that moment, with all that is in it. A time already past works too.
  Your clock counts, and the home reads it from `now`.
- `app_at`: see "A page from another address".
- 400: a `kind` that you don't have, another `kind` than before, an `app_at` that is no address, or
  a place closed with a last frame. 507: one place too many. The place of another home gets the 404.

### `DELETE /v1/place/{place}` (home)

Closes the place. The body is empty, or one frame `to_phone`, which is then the last one. The
answer is 204, also if the place is gone or closed already: the home asks again when an answer got
lost. Another home's place gets the 404. A bad last frame gets 400 and an oversized one 413.
A bad last frame for a missing place gets 400 too. A valid one gets 204 and creates nothing.
If replacing the contents of an open place with the last frame would exceed `stored`,
answer 507 and leave the place as it was.

If the place was closed before with a frame, another frame changes nothing. A call without one takes
the place away.

- Without a frame, the place is gone and may be opened again.
- With one, everything else in it goes, and the doors stay for taking. Whoever asks gets this
  one frame, **whatever mark they ask from**. It takes no mail and can't be opened again as long
  as it is there. It goes at its `until`, or when the home takes it away. Without an `until` that can
  be years: a lost phone may ask late. It counts towards `places` and `stored`.

### `POST /v1/exchange` (home)

Everything that the home needs regularly, in one request. The body is a bundle, and so is the answer.

```json
{ "taken": [{ "place": "<name>", "series": 0, "n": 12 }],
  "send_again": [{ "place": "<name>", "series": 0, "n": 14 }] }
```

Do it in this order:

1. **`taken`:** the home has the mail of this place up to this mark. Let go of it, and remember the
   highest such mark, even if it is higher than any mail so far. Then let go of just the marks
   in `send_again`, without advancing that mark. At or below `taken`, `send_again` changes nothing.
   If a piece comes back and is named again in `send_again` or covered by `taken`, let go of it
   again. Here 13 is missing. The phone keeps and resends 13 and 14 until the home confirms
   them inside a sealed message. Until the home says otherwise,
   mail stays however long it takes. Both lists default to empty. Ignore unknown places and
   those of another home. Use a series of 0 or more in both lists. For a negative series,
   a carrier may answer 400 or ignore that mark, as the Rust carrier does.
2. **The frames** of the bundle, each by itself. In a box they go `to_phone`. One that can't be
   taken holds up none of the others. It goes into `not_taken`.
3. **The answer,** with the mail of all its places that isn't taken yet, for each place in the order
   of the marks. What came after the last answer and what came before it look the same: mail is
   given again until released. Go round the places with mail in a fixed order, one frame per
   place per turn, starting with its earliest remaining mark. Stop when the next frame won't
   fit. The next exchange starts with the place after the last one served for this home.

```json
{ "now": 1798400000000, "looking": ["<name>"], "strangers": 3,
  "not_taken": [{ "frame": 0, "why": "too_big" }], "more": false }
```

- `now`: your clock. `strangers`: how many requests got the 404 since you last started.
- `looking`: the places at which somebody asked with `looking=1` in the last 30 seconds, or is
  waiting now with it. Count each door separately.
- `not_taken`: which frame, counted from 0, and why: `no_place` (not there, closed, or not this
  home's), `misfit`, `too_big` or `full`.
- `more`: there is more mail than fits into this answer.
- 413 for a bundle whose frames together have more than four times `piece`. 400 for a body that is
  no bundle, has bytes left over or has too many frames. In a 413, `most` is four times `piece`.
  Refuse before changing anything. An empty frame within the count is a `misfit`.
  A first part and lengths above 1,048,576 bytes together also get 413.
  If there are too many frames and too many bytes, either 400 or 413 is right.
  The Rust carrier reports the first limit it finds.

**The same mark twice.** Keep the first one, and say nothing: a frame is sent again when an answer
got lost. For mail, ignore marks through `taken` too. Only above it can a mark released by
`send_again` come back. Neither list changes any frame to the phone.

**`fresh`.** The home marks all pieces of a whole with it. When **all** its pieces are there, each
of them marked `fresh`, let go of every frame `to_phone` in that place with a lower mark than its
first piece. Not before: until then somebody may still need the old ones. A refused piece doesn't count. Ignore a late frame
below that first mark. In mail, pass over `fresh`.

### `GET /v1/place/{place}/after/{series}/{n}` (a door that may take)

A bundle with the frames `to_phone` that have a higher mark than this one, in the order of their
marks. Everything from the beginning is `after/0/0`. They stay there after that.
Write each number in the path as `0` or decimal digits without a sign or leading zeros.
Any other shape gets the 404.

```json
{ "now": 1798400000000, "home_at": 1798399995000, "more": false }
```

- `home_at`: when the home last made any call to you, including `about`, or `null`. `more`: there are more frames than
  fit. Give at least one if there is one.
- `?looking=1`: somebody has this open in front of them. `looking=0` or leaving it out ends that
  at once for this door alone. Count 30 seconds from the end of a wait, even if cut off.
- `?wait=20`: see "The part `wait`".

### `POST /v1/place/{place}` (a door that may put)

The body is one frame `to_mac`. The answer is `{"taken":"new"}`, or `{"taken":"before"}` if there
is one with that mark or the home has had it. **Say "new" only when it is safe:** if your carrier keeps
its places on a disk, it has to be there also if the power goes off right after the answer.

**Neither "new" nor "before" tells the phone that the home has the piece.** A repeated
`send_again` can let it go again. Keep each piece on the phone and send it again until the
home confirms it inside a sealed message.

- 400: no frame, for another place, or another way. 413: more than `piece`. 507: this place has
  too little of `waiting` left for this frame, or everything is full. A closed place gets the 404
  even for a frame above `piece`.

## The part `wait`

With `?wait=20`, a question that has nothing to give is held until there is a frame, but at most
that many seconds, and at most 60. If the wait ends without a frame, give the usual empty bundle with 200.
If the place reaches its `until`, answer the 404 at once. On closing, answer at once with the last
frame, or the 404 if there is none.

More than one may wait at the same place. A bad wait like `wait=abc` or `wait=-1` counts as 0.
Without this part, answer at once.

## A page from another address

A browser names the address of a page in the header `Origin`. A Nonlinear sends none.

- **No `Origin`:** answer as always.
- **It is your own address** (what comes after `://` is the same as the header `Host`), and the call
  is one of the two at the doors: answer as always. The phone's app may come from you.
- **It is exactly the `app_at` of the place,** and the call is one of the two at the doors: answer as
  always, and add to each answer but the 404 `access-control-allow-origin: <that address>` and
  `access-control-expose-headers: nonlinear`.
- **Anything else,** also `null`: the 404. So for `about` and the calls of the home any `Origin` at
  all means the 404.

`app_at` is `https://` or `http://`, a name and maybe a port, and nothing after that.

**The question beforehand.** Before each such call the browser sends `OPTIONS` to the same address,
without a key. If the place is there, `Origin` is its `app_at`, and `access-control-request-method`
is `GET` or `POST`, answer 204 with:

```
access-control-allow-origin: <that address>
access-control-allow-methods: GET, POST
access-control-allow-headers: Authorization, Content-Type
```

Otherwise the 404. Never send `*`, and never `access-control-allow-credentials`.

*Two things follow.* Somebody who knows both the name of a place and the address of the app can find
out here that the place exists. The name is random and secret, so that is all right. And since the
404 is the same for everybody, a page from another address can't tell a wrong key from a
carrier that doesn't answer.

## The part `app`

You also hand out the files of the phone's app, byte for byte, to anybody and without a key: `/` is
`index.html`, and each other file is at its own path. Use plain names without spaces or escapes.
Skip links and any file or folder whose name starts with a dot. Pass over `Origin` and keys here.
`HEAD` gives the same headers as `GET` with no body. A path with no file gets the 404.
A browser takes your word for the `content-type`. Use `text/html`, `text/javascript`, `text/css`, `image/svg+xml`,
`image/png`, `font/woff2`, `application/wasm`, and `application/manifest+json` for `.webmanifest`. A
`; charset=utf-8` may follow. Each file comes with exactly these headers:

```
content-security-policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; img-src 'self' blob: data:; media-src blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
x-content-type-options: nosniff
referrer-policy: no-referrer
x-robots-tag: noindex
permissions-policy: camera=(self), microphone=(), geolocation=()
```

## What a carrier never does

- It writes no log with a key, a place, an internet address or the size of a piece.
- It calls nobody.
- It changes, cuts, joins or guesses at no frame.
- It never says that it took something that it didn't keep.
- It drops nothing early because it needs room. It refuses the next one with 507.

A phone needs `https`, or it gives the app no camera, no storage and no notices. A carrier can leave
that to a program in front of it, which then has to pass on `Host` and `Origin` as they came.
