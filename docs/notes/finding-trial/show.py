"""show.py S [code]: prints the tables of the trial"""
from judge import *

W, ML = Words(LIB, lambda p: " ".join([p["name"], *p["heads"]])), Meaning(LIB, "lib")
OPEN = {"Latn": -9, "Jpan": -9}
print("which way, by the 13 answered ones of the 20 (right, average of 1/place):")
rank = {}
for way in WAYS:
    at = [place(LIB, q, turns(ML.both(q, way, OPEN))) for q in BAR if q["right"]]
    rank[way] = (sum(0 < x <= 5 for x in at), round(sum(1 / x for x in at if x) / len(at), 4))
    print("  ", way, rank[way])
WAY = max(rank, key=rank.get)
BARS = bars_for(ML, WAY)
print("way:", WAY, "| bars:", BARS)
SHARE = word_share(W)
print("share for any word:", SHARE)
if CODE:
    W, M = Words(P, title), Meaning(P, "code")
else:
    M = ML


def systems(q):
    today, any_, m = W.anew(q["ask"], True), W.anew(q["ask"], False, share=SHARE), M.both(q, WAY, BARS)
    return {"today": today, "today by FTS5": W.fts(q["ask"], True), "any": any_, "any, no share": W.anew(q["ask"], False),
            "meaning": turns(m), "today+meaning": join(P, q, today, m), "any+meaning": join(P, q, any_, m)}


kinds, res = list(dict.fromkeys(q["kind"] for q in Q)), {q["id"]: systems(q) for q in Q}
names = list(res[Q[0]["id"]])
ok = lambda q, n: 0 < place(P, q, res[q["id"]][n]) <= 5 if q["right"] else not res[q["id"]][n]
print("\nright among the first five; for 'nothing': says that nothing fits")
for n in names:
    print(f"{n:16}", *[f"{k} {sum(ok(q, n) for q in Q if q['kind'] == k)}/{sum(q['kind'] == k for q in Q)};" for k in kinds], "all with an answer", sum(ok(q, n) for q in Q if q["right"]))
for a, b in (("today", "today+meaning"), ("any", "any+meaning")):
    print(f"{b}: won", [q["id"] for q in Q if ok(q, b) and not ok(q, a)], "lost", [q["id"] for q in Q if ok(q, a) and not ok(q, b)])
print("\nall ways by meaning alone, no bar, right:", {w: sum(0 < place(P, q, turns(M.both(q, w, OPEN))) <= 5 for q in Q if q["right"]) for w in WAYS})
print("\nplace of the right passage | " + " | ".join(names))
for q in Q:
    print(q["id"], "|", q["ask"][:80], "|", " | ".join(str(place(P, q, res[q["id"]][n]) or "-") if q["right"] else f"{len(res[q['id']][n])} hits" for n in names))
B = Meaning(P, "code" if CODE else "lib", True)
near = lambda M, q: 0 < place(P, q, turns(M.both(q, WAY, BARS))) <= 5
print("\none byte, meaning alone, right:", sum(near(B, q) for q in Q if q["right"]), "| four:", sum(near(M, q) for q in Q if q["right"]), "| differ:", [q["id"] for q in Q if q["right"] and near(B, q) != near(M, q)])
if not CODE:
    same = sum(W.fts(q["ask"], a)[:5] == W.anew(q["ask"], a)[:5] for q in Q + BAR for a in (True, False))
    print("order anew, first five the same as FTS5:", same, "of", 2 * len(Q + BAR))
    random.seed(7)
    pages = sorted({p["page"] for p in LIB})
    hidden = set(random.sample(pages, len(pages) // 3))
    may = {p["id"] for p in LIB if p["page"] not in hidden}
    for a in (True, False):
        qs = [q for q in Q if any(is_right(LIB, q, p) for p in may)]
        f = [0 < place(LIB, q, [p for p in W.fts(q["ask"], a) if p in may]) <= 5 for q in qs]
        g = [0 < place(LIB, q, W.anew(q["ask"], a, may)) <= 5 for q in qs]
        turned = sum([p for p in W.fts(q["ask"], a) if p in may][:5] != W.anew(q["ask"], a, may)[:5] for q in qs)
        print("a third hidden,", "all words" if a else "any word", "|", len(qs), "questions | right by FTS5", sum(f), "| anew", sum(g), "| other first five", turned)
    first = {}
    for p in LIB:
        first.setdefault(p["page"], p["name"] + " " + re.split(r"(?<=[.!?。])\s", " ".join(p["text"].split()))[0])
    lines, order = {k: set(W.stems(v)) for k, v in first.items()}, {k: i for i, k in enumerate(first)}

    def by_map(q):
        a = set(W.stems(q["ask"]))
        return sorted([k for k in order if a & lines[k]], key=lambda k: (-len(a & lines[k]), order[k]))[:3]

    got = {q["id"]: any(P[p]["page"] in by_map(q) for p in range(len(P)) if is_right(P, q, p)) for q in Q if q["right"]}
    print("map alone, right page among three:", {k: sum(got[q["id"]] for q in Q if q["kind"] == k and q["right"]) for k in kinds}, "| nothing fits:", sum(not by_map(q) for q in Q if not q["right"]))
    print("map found:", [i for i, v in got.items() if v])

# Save the columns without limits for the last two tables.
columns = {}
for q in Q:
    hits = turns(M.both(q, WAY, OPEN))
    first = P[hits[0]]
    name = first["name"] if CODE or first["page"].startswith("shop/") else first["page"].split("/")[-1]
    columns[q["id"]] = [place(P, q, hits) or "-" if q["right"] else "hits" if hits else "nothing", name]
(S / ("code-apple.json" if CODE else "lib-apple.json")).write_text(json.dumps(columns, ensure_ascii=False))
