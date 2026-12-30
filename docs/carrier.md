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
hand it out too. These settings also work in the Rust program.

| Setting | At first | What it controls |
|---|---|---|
| `CARRIER_LINES` | `none` | Open lines per home |
| `CARRIER_DOOR_LINES` | 8 | Open lines per door in a place. Replace the oldest |
| `CARRIER_QUEUE` | 32 | Room messages waiting for one reader. The separate queue for replies has the same size |
| `CARRIER_PATIENCE` | 10 | Seconds to show the keys, finish an HTTP request head, or resume a message partway through |
| `CARRIER_STRANGERS` | 128 | Connections waiting to show a key across this carrier. With no room left, the one that has done the least for the longest goes |
| `CARRIER_STRANGER_BYTES` | 4194304 | Bytes held together by connections that haven't shown a key yet. At least 16384. The first message of a home can be up to 1048576 long, so less than that keeps out homes with very many devices |
| `CARRIER_ANSWER` | 600 | Seconds in which somebody without a key may take no byte of an answer, such as a file of the app |
| `CARRIER_MESSAGE` | 3600 | Seconds to finish one message, even if bytes keep coming |
| `CARRIER_SLOW` | 600 | Seconds a write to a line may be blocked since the last byte went out |
| `CARRIER_QUIET` | 90 | Seconds without a byte from the device |
| `CARRIER_PIECE` | 614400 | Bytes per frame, including the head |
| `CARRIER_WAITING` | 6291456 | Bytes of mail waiting in one place |
| `CARRIER_STORED` | 268435456 | Bytes stored for one home |
| `CARRIER_PLACES` | 1000 | Places per home |
| `CARRIER_FRAMES` | 4096 | Frames per bundle. The format itself stops at 4096 |
| `CARRIER_REQUESTS_A_DAY` | `none` | Calls with good keys per UTC day across this carrier |

Use positive whole numbers. Use `none` to remove a limit. Keep a finite queue
so one slow reader cannot fill memory. The home sets its live limits in an exchange.
Leave `CARRIER_LINES` at `none` if possible. A guest who gets `"full"` can
learn how many other lines are open. If you set it, leave room for well
over eight lines per door, or more if you raise `CARRIER_DOOR_LINES`.

If the service around the carrier has other allowances, set `CARRIER_ALLOWANCE`
to the JSON list shown under `about`. By default there are none. The program
reports those numbers as given. The service counts and enforces them.

Then run the kit in the first shell. Use the address the carrier printed.

```sh
CARRY_KIT_HOME="$KEY" cargo run -p nonlinear-carry-kit -- http://127.0.0.1:8080
```

The kit exits 0 only when every check says "ok". It exits 1 if anything is
wrong, also with the command itself. If nothing failed but any check still says
"not looked at", it exits 2.
The last line counts the checks left out. Read the reasons above it and try again.
Even a part the carrier doesn't offer counts as left out.

The kit looks at more if you tell it more. `--again <command>` stops your carrier hard and starts it again,
`--app <folder>` has the files that you hand out, and `--use-up-the-day` lets it use up what is
left of a day. Use a test home with empty boxes. The kit temporarily changes its live limits
and puts them back. The kit takes away the places it opens, including closed ones.
With `--again` it stops the carrier once with mail waiting and once with a box
closed, before the home takes it away.

The kit samples delays like 50 ms. It can't rule out smaller differences.
If the carrier's clock says a door may have expired before the line opened,
the kit tries again with more time. It leaves the line asleep until expiry.
It counts how long a reader kept waiting from the end of the call that
should wake it. An answer at the end of the full wait can't show that
the change woke the reader. The kit also asks a reader to wait for 35 seconds.
The home must still be able to get through in 30 seconds.
If a wait or a turn may already have ended, the kit can say "not looked at".
Try again when the connection is quicker.
It checks that closing twice keeps the first frame, that it stays for over
five seconds, and that the home or an agreed end can remove it. Keeping it
for 30 days and beyond is the carrier's promise. The kit can't wait for weeks.
It can fill up to 64 MiB of `stored` after removing a closed box.
It skips limits too large to try, checks pages over HTTP and never inspects files.
Some checks need room for several frames at once. The kit says when it leaves them out.
It counts refused lines in `strangers`. Once it stays quiet for 13 seconds, because
some services let a program sleep after ten. Then `strangers`, `requests_today` and
`looking` still have to be right. It doesn't look at `home_at` or the turns after a sleep.
It doesn't wait out the deadlines for
an unfinished message or a quiet line, or check the 60-second ceiling on a wait.
Four pieces cross each way, but that alone can't show whether the carrier
keeps reading during a blocked write.

The kit asks for small TCP buffers on its lines and on the relay's lines.
Before and after showing a key it sends 131,072 pings without reading.
A carrier can stop reading, end the line or replace waiting pongs. If every
pong comes back, try with a piece limit of at most 4 MiB. With larger pieces
or no limit, even a bounded queue can hold the whole sample. The kit says
"not looked at" then. It says the same if all sixteen steps fit when it
tries to block a write before taking away a door.

## The words

- **Home:** the Nonlinear that has the board. It alone opens and closes places.
- **Place:** a box, log or room. A box carries mail both ways. A log is written once by the
  home and read by many. A room passes on live messages and keeps no copy.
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
Do the same with a body that you don't need, before any other answer: what is left
of it would be taken for the next request. If it doesn't end in time, close the
connection. Refuse an upgrade that brings a body, with the usual 404.

**The key** for HTTP calls comes in the header `Authorization: Bearer <64 letters>`, never in an address. A line takes its keys in the first message only.

The Rust client sends `User-Agent: Nonlinear/<version> (+https://github.com/mmayasaurus/nonlinear)`
on HTTP calls. It gives no details about the person or the Mac.

Apply the same rules when a WebSocket upgrade fails. Only 404 with our version
header means the door is unknown. A bare 429 means the allowance ran out.
A 301, a bare 404, 502, 503 or a plain 200 is no proof of lost access.
Keep the work. Report a different version separately. Never follow a redirect.

**The 404 that everybody gets.** Its body is empty. It is the answer to: no key, a wrong key, the
key of another place, a key that may not do this, a place that isn't there, an address or a method
that isn't on this page, a name or a number of the wrong shape. (For the files of the app see
"The part `app`".) All of them are the same, byte for byte, headers too. (Only `date` may differ, and what a program in front of yours adds to every answer.) Look at
the shape first, then at the key, and only then at anything else, so that a stranger costs little
and stores nothing.

**Other refusals** go only to somebody whose key fits. They have a small JSON body:

| Status | Body | When |
|---|---|---|
| 400 | `{"why":"…"}` | The key fits, but the question doesn't. A short sentence in plain English |
| 413 | `{"most":614400}` | Too big. `most` is how many bytes may come |
| 429 | `{"until":1798416000000}` | The day or the month is used up. It ends then. Leave `until` out if you don't know |
| 503 | `{}` | Your program or its database has a fault. The caller keeps its work and asks again later |
| 507 | `{}` | Nothing more fits |

A 503 may also go to somebody without a key, if the fault keeps you from looking it up.
Then give it to everybody whose key you couldn't look up, whatever place they name.
Say nothing in it about what went wrong or where. A caller can't tell whether its call was done, so the
same call twice has to do no harm.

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
  for a log or a live room. A box refuses it.
- `series` (0 or more) and `n` (1 or more) are its mark. In a place, two frames that go the same way
  never have the same mark.
- `piece`: `[2, 5]` is the second piece of five. All pieces of one whole have the same `series`, and
  each has its own `n`, one higher than the one before. So `n` is never lower than the first number
  in `piece`. A whole has at most 65,535 pieces.
- `fresh`: explained at "Exchange".

The head is one JSON object in UTF-8. Write the direction as text. All seven fields are required,
including `fresh` and `piece`. Each may occur only once. Keep the exact bytes, including spaces. The seal covers them too.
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
  "parts": ["box", "wait", "log", "line", "room"], "numbered": true, "measured": true,
  "requests_today": { "<place>": 17 }, "live_today": { "<person>": 2 },
  "live": { "per_second": 20, "per_day": 2000000, "person_day": 100000,
            "early_wait": 1000, "look_ms": 1000, "most_bytes": 65536 },
  "limits": { "piece": 614400, "frames": 4096, "waiting": 6291456, "places": 1000, "lines": null, "door_lines": 8, "stored": 268435456,
    "allowance": [{ "of": "requests", "most": 100000, "used": 1200, "ends_at": 1798416000000 }] } }
```

- `parts`: `box` has to be there. The other parts are optional. A room needs a line.
  Without a log, use a box per reader. Without a line, ask with `after`. Without a room,
  send changes as mail. `numbered` and `measured` describe rooms. Missing means false.
- `piece`: the most bytes of one frame, head and all. `waiting`: the most bytes of mail to the home
  that may wait in one place. Frames to the phone count only towards `stored`.
  `places` counts all places of one home, even closed places with a last frame. `lines`: open lines per home.
  `door_lines` counts lines with one key in one place. `stored`: the most bytes of everything of one home.
- `allowance`: what a day or a month has, if it has an end. `of` is `requests`, `rows`, `messages` or
  `out` (bytes that go out). `used` is `null` if you don't know. Without an allowance,
  send an empty list (`"allowance": []`), never `null`.

Count a day from midnight UTC for the whole carrier. One door can use it
up for everybody. Only the home sees `requests_today`, one count per place of its own.
A missing place or field means zero. Count calls through each door, including a door's
`about` at every place where the key fits. The home's calls count towards the day too.
If the home's key is also a door key, its `about` needn't count at the place.
The Rust carrier counts it for the home alone. Opening a line counts once for the day
and once at each named place. Each mail or change of looking counts at its place.
Live bundles have their own count. Strangers don't count.

Only the home gets `live` (its current live limits) and `live_today` (accepted room bundles by
person across all its rooms since midnight UTC). Omit both for a door. Set every allowance's
`used` to `null` for a door, even one that may write.

Once the day runs out, pause sending. The home counts use and sets its pace by
`now` in the latest exchange. Ask `about` again within an hour even if no
allowance ends. When `now` reaches or passes any `ends_at`, ask `about` once
for all the limits. If the dates stay old or the call fails, wait at least
five seconds by the home's own timer before asking again. Keep counting meanwhile.
An answer to `about` can have the same wrong date. Keep a count even when
it disappears from the list. Drop it only when both clocks are at least a
day past its end. The Rust client keeps 4,096 separate counts per carrier
unless the home sets another number with `Used::with_limit`. If dates keep
changing and no more fit, it treats the extra allowances as spent for at
most two days at a time. Give at most 100 allowances in `about`, including
the daily request limit. The home keeps its previous limits if it gets more.

Where you can, still let the home call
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

- `may` is `take`, `put` or `both`. `most` is for rooms. See below.
- `until`: the place goes by itself at that moment, with all that is in it. A time already past works too.
  Your clock counts, and the home reads it from `now`.
- `app_at`: see "A page from another address".
- 400: a `kind` that you don't have, another `kind` than before, an `app_at` that is no address, or
  a place closed with a last frame. 507: one place too many. The place of another home gets the 404.

### `DELETE /v1/place/{place}` (home)

Closes the place. The body is empty, or one last frame, `to_phone` for a box or
`to_all` for a log. A last frame for an open room gets 400. Closing ends its lines. The
answer is 204, also if the place is gone or closed already: the home asks again when an answer got
lost. Another home's place gets the 404. A bad last frame gets 400 and an oversized one 413.
A bad last frame for a missing place gets 400 too. A valid one gets 204 and creates nothing.
If replacing the contents of an open place with the last frame would exceed `stored`,
answer 507 and leave the place as it was.

If the place was closed before with a frame, another frame changes nothing.
A call without one takes the place away.

- Without a frame, the place is gone and may be opened again. Give back its space.
- With one, everything else in it goes, and the doors stay for taking. Whoever asks gets this
  one frame, **whatever mark they ask from**. It takes no mail and can't be opened again as long
  as it is there. It goes at its `until`, or when the home takes it away. Without an `until`
  that can be years: a lost phone may ask late. It counts towards `places` and `stored`.

If the answer gets lost, repeat the same call with the same body. An empty
body would remove the last frame. If a program sits in between, check that
it passes the body of a `DELETE` through unchanged.
On disk, save each change in one transaction
before answering. After a hard stop between the two calls, only the last frame
may be read. The box must still refuse mail.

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
2. **The frames** of the bundle, each by itself. In a box they go `to_phone`, in a log `to_all`. Rooms take none. One that can't be
   taken holds up none of the others. It goes into `not_taken`.
3. **The answer,** with the mail of all its places that isn't taken yet, for each place in the order
   of the marks. What came after the last answer and what came before it look the same: mail is
   given again until released. Go round the places with mail in a fixed order, one frame per
   place per turn, starting with its earliest remaining mark. Stop when the next frame won't
   fit. The next exchange starts with the place after the last one served for this home.
   If your program forgot that place in a sleep or a restart, begin at one picked by chance.
   Then each place still gets its turn.

```json
{ "now": 1798400000000, "looking": ["<name>"], "strangers": 3,
  "not_taken": [{ "frame": 0, "why": "too_big" }], "more": false }
```

- `now`: your clock. `strangers`: how many requests that reached the store got
  the 404 and how many lists got the 1008 since you last started. A carrier may
  refuse a bad path, a missing or malformed key or a wrong home key in front of
  its store, without waking it. It doesn't count those here. They still count
  toward what the service around it allows in a day. A service may let a program
  sleep when nobody calls. Save `strangers` and `requests_today` before that. After a
  hard stop the last calls may be missing. The program for Cloudflare can then lose
  fewer than 100, unless a save failed or strangers have brought all the saves that
  it allows them in a day.
- `looking`: the places at which somebody asked with `looking=1` in the last 30 seconds, or is
  waiting now with it. Count each door separately. A quiet time must not end the 30 seconds.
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
of them marked `fresh`, let go of every frame from the home in that place with a lower mark than its
first piece. Not before: until then somebody may still need the old ones. A refused piece doesn't count. Ignore a late frame
below that first mark. In mail, pass over `fresh`.

### `GET /v1/place/{place}/after/{series}/{n}` (a door that may take)

A bundle with the frames from the home that have a higher mark than this one, in the order of their
marks. Everything from the beginning is `after/0/0`. They stay there after that.
Write each number in the path as `0` or decimal digits without a sign or leading zeros.
Any other shape gets the 404.

```json
{ "now": 1798400000000, "home_at": 1798399995000, "more": false }
```

- `home_at`: when the home last made any call to you, including `about`, or `null`. After a sleep or
  a restart it may be up to a minute too early. `more`: there are more frames than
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

## Logs

Open with `"kind":"log"`. Only the home writes, through `exchange`. Refuse a door's
`POST` with the usual 404, even for `both`. A reader needs `take` or `both`.
Add `"first":{"series":7,"n":3}` to a door to let it begin **at** that mark.
Without it, begin at the start. With repeated grants use the earliest permitted mark.
Apply this before counting frames or computing `more`, including for a last frame.
On an open log the caller's `after` is exclusive. Give only what passes both tests.
A closed log ignores `after` as a closed box does. The door's starting mark still applies.
For a log, `home_at` is `null`. Activity at another place says nothing here.

Keep one copy of each mark. Reading adds no row, changes no mark and takes nothing
from another reader. The same rules for repeats, storage and complete `fresh` wholes
apply as in a box. A reader keeps its own last applied mark. A door alone never
makes it safe to give somebody old text. The home seals the right history for them.

## Open lines

Upgrade **GET `/v1/line`** to WebSocket version 13 with the usual response headers
for `carry/1`. In the 101 reply add one `Nonlinear-Message` header. Give the
seconds allowed for a message as a positive whole number, or `none`. Rust
takes this from `CARRIER_MESSAGE`. Give the largest piece in bytes in one
`Nonlinear-Piece` header. With no piece limit give 67,108,864 (64 MiB).
For a missing, repeated or unreadable header the client assumes 3,600 seconds
or 614,400 bytes, respectively. The kit requires both headers.
Send no WebSocket bytes before the 101 reply.

No query, key, cookie or subprotocol is needed. Send no place or key
in the address or headers. The first message is a JSON **text** array, at most
1,048,576 bytes. Use a distinct place for each entry, all of one home.

```json
[{"place":"<log>","key":"<door key>","after":{"series":7,"n":3},"looking":true},
 {"place":"<box>","key":"<door key>"},{"place":"<room>","key":"<door key>"}]
```

Send nothing more until the carrier answers `open`: until then, all that comes
counts towards the list. Check the entire list before admitting anything. An empty list fails. Each key must
fit its own open place. A browser sends `Origin`. It must be your own address or the
exact `app_at` of **every** place. A native client sends none. A refused list gets
one close with code 1008 and no reason. Treat a missing place, a wrong key, expired
access and a key still waiting to return alike. Avoid revealing which check failed
by the time it takes. Rust waits until at least 50 ms from reading a refused list.
Check access before any limit. Count a refused list in `strangers`.
After a 1008 ask each box and log with `after`. A closed box gives its last
frame there. Leave closed places out when opening the line again.
When a door is at its limit, replace its oldest line. Do this for each
door in the list. Count each replaced line once. If the home still has
no room, answer `"full"` and keep the old lines. Replace them only on admission.
Whoever isn't let in because of `"full"` or `used_up` still counts among those who
wait, and has `CARRIER_PATIENCE` seconds in all to take that answer.

**A sign of life.** After 30 seconds without sending anything the device
sends the text `here`. Answer with the same text. These are the only text
messages after the list. Neither spends a call or a live turn. The client
normally ends a line after 90 seconds without a byte. The Rust carrier
uses 90 seconds unless `CARRIER_QUIET` says otherwise. Remove the line from `looking`
as soon as it ends. WebSocket pings and pongs still work. A page needs none.

Only mail waits for a receipt. Answer each mail in order with `posted` or
`full`. A live bundle or a look never extends the wait. While the oldest mail
awaits its receipt, allow 90 seconds of silence plus `Nonlinear-Message`
seconds times the bytes of its frame divided by `Nonlinear-Piece`. With
`none`, silence alone cannot end that wait. A broken socket or the deadline
of a blocked send still ends the line. After the last receipt allow 90
seconds again.

Every incoming byte counts on both sides. A slow piece may take more than
90 seconds. While the other side takes it in, it may look for minutes as if it had
stopped, for the same reason as with a file below: so a blocked write of mail has
`CARRIER_SLOW` seconds. Whoever says nothing in the meantime goes after 90. If a line
has nothing coming, a blocked write ends it after `CARRIER_PATIENCE`.
The first list still has to arrive within `CARRIER_PATIENCE`.
After admission, give an unfinished message that long to make progress and
at most `CARRIER_MESSAGE` in all. A ping on its own leaves no message open.
A ping between fragments doesn't restart the hour. Keep a finite deadline
so a trickle can't hold a place forever.

Bound connections that haven't shown a key yet, both by count and by shared
bytes, across plain requests, files of the app and waiting lines. In Rust,
`CARRIER_STRANGERS` and `CARRIER_STRANGER_BYTES` bound them together. When a
ceiling is reached, somebody goes: from the address that holds the most, the
connection that has done the least for the longest. If bytes run out, that is the one
that holds the most without coming closer to the end of its first message. If nobody
but the one that asks is at that address, the next address is looked at. One with more than half of
its first message here stays while there is another, but a few bytes are enough to
look like that. So if more than half of those at that one address have come that
far, or hold more than half of its bytes, that counts for nothing. Half a head counts
for more than silence, until more than half of them have sent at least that. Once a
key is checked, the connection leaves that pool until a
request without one, and while the next head arrives nobody takes its place away:
it only has its clock. (The beginning of a head that came in one packet with the
body before it has none. It holds 8 KB at most.) Each request and each line on a connection that is used
again counts for itself. A waiting line refused or evicted before admission closes
with 1008 and no reason, and counts in `strangers`. Unfinished HTTP request heads also time out after
`CARRIER_PATIENCE`, counted from the moment when the answer before them has gone
out, and 404 responses close the connection. Blank lines before a request belong
to its head, and more than four are refused. A slow phone may take as long as it
needs for a file, but if it takes nothing for `CARRIER_ANSWER` seconds, the
connection ends. That is ten minutes at first, because the system reports headway
only in steps of several hundred kilobytes: a phone that takes 1 KB a second is
silent for minutes in between. Until then its place can still go to somebody else.

**Behind a proxy.** The carrier itself bounds how many strangers wait and how
much they hold, but behind a proxy on the same computer all of them come from
one address, so it can't tell a flood from a phone. The proxy in front has to
limit how many connections each address may open at once and in a second.
What is left without that: whoever has to wait while 128 others arrive can be sent
away, also with a good key, if its list or a new connection's first head isn't
whole by then. With 150 strangers a second, all the time, that hit about one in five
of the devices that took a second.

Every other message after the list is a **binary WebSocket message** with one bundle.
The table gives its JSON part. Only rows that say “frame” carry a second part,
one unchanged frame. Keep the carrier's replies on a line to the fields in this table.
Never send another person's counts. Receivers pass over unknown fields
everywhere. Pass over an unknown kind of message and its frames too. For a send to the
carrier the JSON and lengths together may use up to 1,024 bytes beside `piece`.
The place comes from the frame's `mailbox`.

The Rust carrier uses axum's WebSocket upgrade. The client uses
tokio-tungstenite on the connection to the checked address. Both use WebSocket version
13. Mask every client frame. A message may arrive in pieces, with a ping between
them. Answer a close from either end.

Axum sets one limit for the whole connection. Set both the WebSocket frame limit
and the message limit to the larger of the door list and bundle limits. Refuse a
frame above that size from its header. Count all fragments toward the message
limit. Check the separate limit for the list or bundle before decoding it. With
no `piece` limit, the Rust carrier uses the client's 64 MiB answer limit for a
bundle on a line. Bound the write buffer too, even before a key is shown.
Rust allows twice the larger size for outstanding writes, including automatic
answers to pings. Do not keep a separate list of unanswered pings.

The app's client currently uses `ws://` on the same Mac. A carrier over `https`
will need `wss://` with TLS on the checked connection. Verify the certificate
and host name before sending any keys. Never follow a redirect with them.

| Who sends | JSON | What it means |
|---|---|---|
| Carrier | `"open"` | All doors admitted. Listen for both stored and new steps now |
| Carrier | `"step"` | One frame from a box or log the line may read |
| Device | `{"looking":{"place":"<place>","yes":true}}` | Begin looking, or use false to end it. Needs take |
| Carrier | `"looking"` | That change was made. The home sees the place in `looking` while any line looks |
| Device | `"mail"` | One `to_mac` frame to a box with put |
| Carrier | `{"posted":"new"}` or `{"posted":"before"}` | Same as putting mail over HTTP. Keep the piece until the home confirms it |
| Carrier | `"full"` | Mail did not fit. Keep it and try again later. The line stays open. At admission only, this ends the attempt |
| Carrier | `{"used_up":{"until":1798416000000}}` | The day for calls ended. End the line. Keep unsent work and try again then |

`looking` defaults to false and `after` to zero. Subscribe before reading. Send each
visible step once, taking turns across places. Start with stored steps in
mark order. In a box, never wait for a gap. A number may be missing for good.
Send a late step once when it comes, even after higher numbers.

In an open log, start each series at 1. Wait at a gap until it fills or a
complete new whole replaces it. A door's first mark may begin later.
HTTP `after` gives all available marks in order, including after a gap.
With either method, save the mark only through the last applied number
before the first gap. Pass over steps already applied. After a break use
that saved mark in the next list. The carrier keeps no reader position
after the line ends.

Read and write at the same time. Bound the replies waiting to go out.
Rust reserves room for a receipt before taking mail. It leaves stored
steps in place until the writer can take them. The client keeps reading
during a send. Up to 512 mails can wait for receipts. The client can hold
512 answers and up to 64 MiB of frame data for the next receive calls.
If a mail or answer won't fit, the client ends the line. After the waiting
answers it reports `NotThere`. Reconnect at the saved mark. Don't increase
the wait after each such break while catching up.
Give each call one deadline. A trickle of bytes never extends it.

Let an idle line sleep. A revoked door must end the **whole** line within one second,
including a blocked write. Expiry, closure, a changed grant or a changed page address
also end it. End a malformed or unauthorized send without naming a place. Keep no
unbounded queue. If a reader falls behind, end its line. Never wait for a socket
while holding the places. Bytes already sent cannot be called back.

## Rooms

Open with `"kind":"room"`. No HTTP `after`, mail, steps or replay. The home can add
`"person":"<random place-shaped id>"` to every door of one person, across rooms
and devices. Without it, use that door's fingerprint. A repeated fingerprint in
one room must have the same person and `most`. These are opaque labels, never names.

| Who sends | JSON | What it means |
|---|---|---|
| Device | `"live"` or `"look"` | One sealed `to_all` frame. Live needs put. A look needs take and can only carry presence |
| Carrier | `{"pace":{"ms":100,"accepted":true}}` | Only to the sender. Wait this long before sending the same kind again. If false, keep the bundle and retry then |
| Carrier | `{"live":{"number":17,"look":false}}` | The frame, to each current reader including the sender if it may read |
| Carrier | `{"wait":{"ms":1000}}` | This line sent early. End it and wait this long |
| Carrier | `{"wait":{"place":"<room>","ms":1000}}` | Wait before sending here. Reading and other places carry on |
| Carrier | `{"too_big":{"place":"<room>","most":65536}}` | Send a smaller live frame or use mail. The line stays open |

A numbered carrier assigns one increasing number per accepted bundle, from 1 in
each room. All readers get the same order. Keep the counter even after
everyone leaves. A choice that depends on order must never see a number
twice. Keep no history.
A pace comes before the sender's own copy. No line hears a count, timestamp,
other room, change of membership or another person's pace. Check signatures and
rights at both ends. A carrier cannot tell what is in a look. Keep work locally
and send it as mail too. Live delivery gives no receipt for saved work.

The home may set these limits in the first part of an exchange. Omit `live` to
leave them alone. Inside it a missing field takes its default below. Each accepts
a positive whole number or `null` for no limit. Changing limits resets no counts.

```json
{"live":{"per_second":20,"per_day":2000000,"person_day":100000,"early_wait":1000,"look_ms":1000,"most_bytes":65536}}
```

- `per_second` counts accepted bundles in any rolling second across all rooms of a
  home. If full, answer with the next pace and `accepted:false`. Give no number.
- `per_day` and `person_day` count accepted bundles until midnight UTC. At half of
  the home's live day, double the interval. At either daily limit, still
  admit the line. Answer sends with a wait naming the room until midnight UTC.
  Use the date only for days. Measure intervals with a clock that only goes forward.
- Count people who send, across all their lines and reconnects. Keep a sender active
  for a second or through both next turns, whichever is longer. At 20 per second
  the intervals for up to 2, 4, 6, 10 and 25 senders are 100, 200, 300, 500 and
  1,250 ms. Beyond 25, double with each doubling of the group. Scale by 20 divided
  by `per_second`, rounding up. With no ceiling omit that step.
- A door's `most` is a further ceiling in bundles per second, or `null` for none.
  `look_ms` adds a minimum interval between looks. Use the longest interval.
  Zero in a pace means the same kind can go again at once.
- Keep separate turns for `look` and `live`, both for the person and for each
  line of that person. A pace applies to the kind just sent. A look takes
  no writing turn. Both kinds count toward the same allowances.
  If another device used the turn, reply with the remaining interval and
  `accepted:false`. Only sending before this line's own turn is early.
- `early_wait` gives the first wait in milliseconds. End the early line.
  Double the wait each time, up to 60 seconds. Start over after five minutes
  without an early send. During the wait, admit other lines and answer sends
  with a wait naming the room. If `early_wait` is `null`, answer early sends
  with `accepted:false` and the remaining interval. Keep the line open.
- `most_bytes` counts the live frame including its head, for looks too.
  Use the smaller of this and `piece`. With `null`, use `piece` alone.
  Give an oversize frame no turn, number or delivery.

**Without numbers** (`numbered:false`), live messages have `number:null`. Before
a choice needing an order, send `{"first":{"place":"<room>","id":"<random id>"}}`.
Expect `{"first":17}`. One question at a time per door. Retrying the same id gives
the same number. A new question gets a higher one. Carry that number inside the
sealed message. Never wait for a missing turn. **Without measurement**
(`measured:false`), no pace comes. The home measures instead. While it sleeps
senders pace themselves locally. That cannot restrain a changed client.

### When a Cloudflare object sleeps

Keep one home in one Durable Object. Keep the sealed logs and mail through
restarts. Keep each socket's grants, admission order, position, turns for
looks and writing, and last activity through sleep. Save both turns for
each person, room counters, live budgets and waits.
Check access again on waking before delivery. Keep the deadline for showing
keys separate. A sign of life never admits a socket.

Use [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/api/state/).
Accept sockets with `ctx.acceptWebSocket(ws)`. In the constructor set

```js
ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("here", "here"))
```

This applies to all sockets on the object. The reply does not wake it.
On an alarm, compare the last ordinary message time with
`ctx.getWebSocketAutoResponseTimestamp(ws)`, a Date or null. Take the later
time. End quiet lines, clear their looking state and set the next alarm for
the earliest deadline. Include each place's `until` even while the object
sleeps. Keep closed places and their last frames through sleep and restarts.
Without an `until`, only the home can take them away.

[Cloudflare's prices](https://developers.cloudflare.com/durable-objects/platform/pricing/)
count one request to open a socket. Automatic replies add no duration charge.
Outgoing messages are free. Budget one request per 20 incoming application
messages. At one every 30 seconds, allow for 2,880 messages or 144 requests
per idle line per day. This is a budget estimate. A text message is different
from a protocol ping. Count alarms and their running time separately.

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
So does any other method, and a path with `%` or `//` in it. A service that hands out the files by
itself, without starting your program, may answer such a method at a file with 405, and such a path
with a redirect to the file's own path. Everybody may see these files, so that tells nobody anything.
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
