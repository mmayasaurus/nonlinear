# A carrier for Nonlinear: `carry/1`

A **carrier** is a small program at some address. It takes in sealed pieces from one side and hands
them to the other, for example from somebody's Mac to their phone. It can read none of them. This
page is all that you need to write one, in any language. Then let the kit try it:

```sh
cargo run -p nonlinear-carry-kit -- key          # a key for the home, and its fingerprint
CARRY_KIT_KEEPER=<that key> cargo run -p nonlinear-carry-kit -- http://127.0.0.1:8080
```

It passes when each line says "ok" or "not looked at". What it doesn't look at isn't promised. It
looks at more if you tell it more: `--again <command>` stops your carrier hard and starts it again,
`--app <folder>` has the files that you hand out, and `--use-up-the-day` lets it use up what is
left of a day. It opens places of its own and closes them again.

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
you don't know.**

**The home's own key.** It is for the calls marked "home", and opens no door of a place. Whoever
sets up the carrier gives it the fingerprint of the home's key, before it starts. There must be no
moment in which the first caller becomes the home. If the carrier serves several homes, each sees
and changes only its own places.

## What every answer has

- The header `nonlinear: 1`: the versions of `carry` that you speak. With several: `nonlinear: 1, 2`.
  Without it, Nonlinear takes the answer for something else that sits at that address.
- The header `cache-control: no-store`.

(Neither is needed on the files of the phone's app, see "The part `app`".)

**The key** comes in the header `Authorization: Bearer <64 letters>`, never in an address.

**The 404 that everybody gets.** Its body is empty. It is the answer to: no key, a wrong key, the
key of another place, a key that may not do this, a place that isn't there, an address or a method
that isn't on this page, a name or a number of the wrong shape. All of them are the same, byte for byte, headers
too. (Only `date` may differ, and what a program in front of yours adds to every answer.) Look at
the shape first, then at the key, and only then at anything else, so that a stranger costs little
and stores nothing. Read and throw away a body of up to four times `piece` before you send this
answer. Otherwise the connection may break before it arrives.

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
  in `piece`.
- `fresh`: explained at "Exchange".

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
hold more than that at once. Nonlinear reads no answer that is longer than 64 MB.

## The calls

### `GET /v1/about`

With the home's key, or with the key of any door. The answer is JSON:

```json
{ "speaks": [1], "program": "my-carrier", "version": "0.1",
  "parts": ["box", "wait"],
  "limits": { "piece": 614400, "waiting": 6291456, "places": 1000, "lines": null, "stored": null,
    "allowance": [{ "of": "requests", "most": 100000, "used": 1200, "ends_at": 1798416000000 }] } }
```

- `parts`: `box` has to be there. `wait` and `app` are explained below. `log`, `line` and `room` come
  in a later version of this page, so leave them out.
- `piece`: the most bytes of one frame, head and all. `waiting`: the most bytes of mail to the home
  that may wait in one place. `places`: how many may be there at once. `lines`: open lines, `null`
  for now. `stored`: the most bytes of everything of one home.
- `allowance`: what a day or a month has, if it has an end. `of` is `requests`, `rows`, `messages` or
  `out` (bytes that go out). `used` is `null` if you don't know.

**Keep to what you name.** Nonlinear cuts its pieces and sets its pace by these numbers.

### `PUT /v1/place/{place}` (home)

```json
{ "kind": "box", "until": null, "app_at": null,
  "doors": [{ "hash": "<fingerprint>", "may": "both", "most": null }] }
```

Opens the place, or makes one that is there exactly like this. **Whoever isn't among `doors` is out
from the next call on,** and a request of theirs that waits ends with the 404. The answer is 204.

- `may` is `take`, `put` or `both`. `most` is for open lines. Pass over it.
- `until`: the place goes by itself at that moment, with all that is in it.
- `app_at`: see "A page from another address".
- 400: a `kind` that you don't have, another `kind` than before, an `app_at` that is no address, or
  a place that was closed. 507: one place too many. The place of another home gets the 404.

### `DELETE /v1/place/{place}` (home)

Closes the place. The body is empty, or one frame `to_phone`, which is then the last one. The
answer is 204, also if the place is gone or closed already: the home asks again when an answer got
lost.

- Without a frame, the place is gone.
- With one, everything else in it goes, and the doors stay for taking. Whoever asks gets this
  one frame, **whatever mark they ask from**. It takes no mail and can't be opened again. It is gone
  after 30 days, or at its `until` if that comes first. If it was closed before, the frame from that
  time stays.

### `POST /v1/exchange` (home)

Everything that the home needs regularly, in one request. The body is a bundle, and so is the answer.

```json
{ "taken": [{ "place": "<name>", "series": 0, "n": 12 }] }
```

Do it in this order:

1. **`taken`:** the home has the mail of this place up to this mark. Let go of it, and remember the
   mark. Until the home says so, mail stays, however long it takes. Pass over places that you don't
   know.
2. **The frames** of the bundle, each by itself. In a box they go `to_phone`. One that can't be
   taken holds up none of the others. It goes into `not_taken`.
3. **The answer,** with the mail of all its places that isn't taken yet, for each place in the order
   of the marks. What came after the last answer and what came before it look the same: mail is
   given again and again until it is in `taken`.

```json
{ "now": 1798400000000, "looking": ["<name>"], "strangers": 3,
  "not_taken": [{ "frame": 0, "why": "too_big" }], "more": false }
```

- `now`: your clock. `strangers`: how many requests got the 404 since you last started.
- `looking`: the places at which somebody asked with `looking=1` in the last 30 seconds, or is
  waiting now with it.
- `not_taken`: which frame, counted from 0, and why: `no_place` (not there, closed, or not this
  home's), `misfit`, `too_big` or `full`.
- `more`: there is more mail than fits into this answer.
- 413 for a bundle whose frames together have more than four times `piece`. 400 for a body that is
  no bundle.

**The same mark twice.** Keep the first one, and say nothing: a frame is sent again when an answer
got lost. The same goes for one that is no higher than what was let go of.

**`fresh`.** The home marks all pieces of a whole with it. When **all** its pieces are there, let go
of every frame `to_phone` in that place with a lower mark than its first piece. Not before: until
then somebody may still need the old ones. In mail, pass over `fresh`.

### `GET /v1/place/{place}/after/{series}/{n}` (a door that may take)

A bundle with the frames `to_phone` that have a higher mark than this one, in the order of their
marks. Everything from the beginning is `after/0/0`. They stay there after that.

```json
{ "now": 1798400000000, "home_at": 1798399995000, "more": false }
```

- `home_at`: when the home last made any call to you, or `null`. `more`: there are more frames than
  fit. Give at least one if there is one.
- `?looking=1`: somebody has this open in front of them. `looking=0` or leaving it out ends that
  at once.
- `?wait=20`: see "The part `wait`".

### `POST /v1/place/{place}` (a door that may put)

The body is one frame `to_mac`. The answer is `{"taken":"new"}`, or `{"taken":"before"}` if there
is one with that mark or the home has had it. **Say "new" only when it is safe:** if your carrier keeps
its places on a disk, it has to be there also if the power goes off right after the answer.

- 400: no frame, for another place, or another way. 413: more than `piece`. 507: this place has
  `waiting` bytes of mail already, or everything is full. A closed place gets the 404.

## The part `wait`

With `?wait=20`, a question that has nothing to give is held until there is a frame, but at most
that many seconds, and at most 60. Then answer as always, with or without a frame. Without this
part, answer at once. More than one may wait at the same place.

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
`index.html`, and each other file is at its own path. `content-type` has to be right, because a
browser takes your word for it: `text/html`, `text/javascript`, `text/css`, `image/svg+xml`,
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
