"""Shared scoring for words and both models, by the rules of what-counts.md. Needs numpy and SQLite with FTS5."""
import base64, collections, json, math, pathlib, random, re, sqlite3, sys
import numpy as np
import cut
S, CODE = pathlib.Path(sys.argv[1]), sys.argv[2:] == ["code"]
P = [json.loads(l) for l in open(S / ("code.jsonl" if CODE else "lib.jsonl"))]
Q, BAR = cut.questions("code-questions.jsonl" if CODE else "questions.jsonl"), cut.questions("for-the-bar.jsonl")
LIB = [json.loads(l) for l in open(S / "lib.jsonl")]
title = lambda p: " ".join([p["page"] if CODE else "", p["name"], *p["heads"]]).strip()


# ---------- by words
class Words:
    def __init__(self, passages, title):
        self.db = db = sqlite3.connect(":memory:")
        db.execute("CREATE VIRTUAL TABLE search USING fts5(kind UNINDEXED, ref UNINDEXED, title, body, tokenize = 'porter unicode61')")
        db.executemany("INSERT INTO search(rowid, kind, ref, title, body) VALUES(?, 'p', ?, ?, ?)",
                       [(p["id"] + 1, p["id"], title(p), p["text"]) for p in passages])
        db.execute("CREATE VIRTUAL TABLE stem USING fts5(t, tokenize = 'porter unicode61')")
        db.execute("CREATE VIRTUAL TABLE stems USING fts5vocab(stem, 'instance')")
        db.execute("CREATE VIRTUAL TABLE seen USING fts5vocab(search, 'instance')")
        self.at = collections.defaultdict(lambda: collections.defaultdict(set))  # stem -> passage -> places
        self.long, self.known = collections.Counter(), {}
        for term, doc, col, offset in db.execute("SELECT term, doc, col, offset FROM seen"):
            self.at[term][doc - 1].add((col, offset))
            self.long[doc - 1] += 1
        self.n = len(passages)

    def stems(self, text):  # each text gets a row of its own
        if text not in self.known:
            row = len(self.known) + 1
            self.db.execute("INSERT INTO stem(rowid, t) VALUES(?, ?)", [row, text])
            self.known[text] = [t for t, in self.db.execute("SELECT term FROM stems WHERE doc = ? ORDER BY offset", [row])]
        return self.known[text]

    @staticmethod
    def typed(ask, all_):  # all_typed and any_of of search.rs
        parts = ask.split() if all_ else re.findall(r"[^\W_]+", ask)
        seen, out = set(), []
        for part in parts:
            if any(c.isalnum() for c in part) and part.lower() not in seen:
                seen.add(part.lower())
                out.append(part)
        return out[:32]

    def fts(self, ask, all_):  # the order of FTS5 itself
        terms = ['"' + t.replace('"', '""') + '"' for t in self.typed(ask, all_)]
        if not terms:
            return []
        return [r - 1 for r, in self.db.execute(
            "SELECT rowid FROM search WHERE search MATCH ? ORDER BY bm25(search, 1.0, 1.0, 5.0, 1.0), rowid", [(" " if all_ else " OR ").join(terms)])]

    def anew(self, ask, all_, may=None, share=0.0):  # the same formula, only over what may be seen
        inside, may = may, range(self.n) if may is None else may
        n, mean = len(may), sum(self.long[d] for d in may) / len(may)
        score, count, weight, total = collections.Counter(), collections.Counter(), collections.Counter(), 0.0
        terms = self.typed(ask, all_)
        for term in terms:
            stems, found = self.stems(term), {}
            for doc, places in (self.at.get(stems[0], {}) if stems else {}).items():
                if inside is not None and doc not in inside:
                    continue
                hits = [c for c, o in places if all((c, o + i) in self.at.get(s, {}).get(doc, ()) for i, s in enumerate(stems))]
                if hits:
                    found[doc] = sum(5.0 if c in (2, "title") else 1.0 for c in hits)
            idf = max(math.log((n - len(found) + 0.5) / (len(found) + 0.5)), 1e-6)
            total += idf
            for doc, tf in found.items():
                score[doc] += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * self.long[doc] / mean))
                count[doc] += 1
                weight[doc] += idf
        keep = [d for d in score if (count[d] == len(terms) if all_ else weight[d] >= share * total)]
        return sorted(keep, key=lambda d: (-round(score[d], 9), d))


# ---------- by meaning
def rows(name, width):
    # Both engines read the same pieces. The multilingual one needs each question just once.
    with open(S / "run" / f"{name}.in") as file:
        inputs = (json.loads(line) for line in file)
        expected = [a["id"] for a in inputs if not width or name != "ask" or a["model"] == "Latn"]
    with open(S / "run" / f"{name}.out") as file:
        for wanted in expected:
            id_, length, cut_, *rest = file.readline().split(" ")
            assert id_ == wanted, (wanted, id_)
            vectors = [np.frombuffer(base64.b64decode(r), dtype=np.float32) for r in rest]
            if width:
                assert len(vectors) == 1 and len(vectors[0]) == 768 and np.all(np.isfinite(vectors[0]))
                vectors = [unit(vectors[0][:width])]
            yield id_, vectors
        assert not file.readline(), "More answers than inputs"


# which row of numbers, minus the library's average, the best piece in place of the average
WAYS = {"1 all": (0, 0, 0), "2 inner": (1, 0, 0), "3 inner-mean": (1, 1, 0), "4 inner,best": (1, 0, 1), "5 inner-mean,best": (1, 1, 1), "6 largest": (2, 0, 0)}
unit = lambda m: m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-9)
byte = lambda m: np.round(m / np.abs(m).max(axis=-1, keepdims=True) * 127)


class Meaning:
    def __init__(self, passages, name, one_byte=False, width=None):
        self.lang = {p["id"]: "Jpan" if not width and p["lang"] == "ja" else "Latn" for p in passages}
        self.pieces, self.of, self.byte, self.cache = {"Latn": [], "Jpan": []}, {"Latn": [], "Jpan": []}, one_byte, {}
        for id_, r in rows(name, width):
            p = int(id_.split(".")[0])
            if r[0].size:
                self.of[self.lang[p]].append(p)
                self.pieces[self.lang[p]].append(r)
        self.ask = {id_: r for id_, r in rows("ask", width)}
        self.of = {m: np.array(v) for m, v in self.of.items()}

    def table(self, m, way):
        if (m, way) not in self.cache:
            row, less, best = WAYS[way]
            t, ids = np.stack([r[row] for r in self.pieces[m]]), self.of[m]
            mean = t.mean(axis=0) if less else 0.0
            if not best:
                order = np.unique(ids)
                t, ids = np.stack([t[ids == i].mean(axis=0) for i in order]), order
            t = unit(t - mean)
            self.cache[m, way] = (unit(byte(t)) if self.byte else t, ids, mean)
        return self.cache[m, way]

    def list(self, q, m, way):  # [(passage, likeness)], the best first
        if not len(self.of[m]):
            return []
        t, ids, mean = self.table(m, way)
        a = unit(self.ask[f"{q['id']}.{m}"][WAYS[way][0]] - mean)
        a, best = unit(byte(a)) if self.byte else a, {}
        for i, s in zip(ids, t @ a):
            best[int(i)] = max(best.get(int(i), -9), float(s))
        return sorted(best.items(), key=lambda x: (-x[1], x[0]))

    def both(self, q, way, bars):
        order = ("Jpan", "Latn") if re.search(cut.CJK, q["ask"]) else ("Latn", "Jpan")
        return [[p for p, s in self.list(q, m, way) if s >= bars[m]][:50] for m in order]


def turns(lists):
    out = []
    for i in range(max(map(len, lists), default=0)):
        out += [l[i] for l in lists if i < len(l)]
    return out


# ---------- together, and right or not
def is_right(P, q, p):
    return any(cut.is_right(P[p], r) for r in q["right"])


def place(P, q, hits):
    return next((i + 1 for i, p in enumerate(hits) if is_right(P, q, p)), 0)


def exact(P, q):
    ask = q["ask"].lower().strip(" ?.")
    return [p["id"] for p in P if p["name"].lower() == ask or (len(ask.split()) > 1 and ask in " ".join(p["text"].split()).lower())]


def join(P, q, words, meanings):
    score = collections.Counter()
    for l in [words[:50], *meanings]:
        for i, p in enumerate(l):
            score[p] += 1 / (61 + i)
    front, w = exact(P, q), {p: i for i, p in enumerate(words)}
    return front + [p for p in sorted(score, key=lambda p: (-score[p], w.get(p, 10**6), p)) if p not in front] + [p for p in words[50:] if p not in front]


def bar(values):  # [(likeness of the first hit, likeness of the right one if it is among the first five, has an answer)]
    marks = sorted({v for a in values for v in a[:2] if v is not None})
    cuts = [marks[0] - 1e-6] + [(a + b) / 2 for a, b in zip(marks, marks[1:])] + [marks[-1] + 1e-6]
    yes, no = [a for a in values if a[2]], [a for a in values if not a[2]]
    good = [sum(a[1] is not None and a[1] >= c for a in yes) / max(len(yes), 1) + sum(a[0] < c for a in no) / max(len(no), 1) for c in cuts]
    top = [c for c, g in zip(cuts, good) if g >= max(good) - 1e-9]
    return (top[0] + top[-1]) / 2


def bars_for(M, way):
    out = {}
    for m in ("Latn", "Jpan"):
        values = []
        for q in BAR:
            if q["right"] and not any(M.lang[p["id"]] == m and is_right(LIB, q, p["id"]) for p in LIB):
                continue  # its answer is in the other model's list
            l = M.list(q, m, way)
            values.append((l[0][1], next((s for p, s in l[:5] if is_right(LIB, q, p)), None), bool(q["right"])))
        out[m] = bar(values)
    return out


def word_share(W):
    grid = [i / 100 for i in range(101)]
    lists = [(q, [W.anew(q["ask"], False, share=s) for s in grid]) for q in BAR]
    good = [sum(bool(q["right"]) and 0 < place(LIB, q, l[i]) <= 5 for q, l in lists) / 13 + sum(not q["right"] and not l[i] for q, l in lists) / 7 for i in range(101)]
    top = [s for s, g in zip(grid, good) if g >= max(good) - 1e-9]
    return (top[0] + top[-1]) / 2
