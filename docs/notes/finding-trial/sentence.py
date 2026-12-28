"""sentence.py S: Apple's older sentence model (English), beside the others, by the same rules"""
import judge
from judge import *
judge.WAYS.update({"average": (0, 0, 0), "average-mean": (0, 1, 0), "best": (0, 0, 1), "best-mean": (0, 1, 1)})
W, M = Words(LIB, title), Meaning([p for p in LIB if p["lang"] == "en"], "sent_en")
M.ask = {k.replace(".sentence", ".Latn"): v for k, v in M.ask.items() if k.endswith(".sentence")}
EN = [q for q in Q + BAR if q["lang"] == "en"]
hits = lambda q, way, b=-9: [p for p, s in M.list(q, "Latn", way) if s >= b][:50] if M.ask[q["id"] + ".Latn"][0].size else []
A = [q for q in Q if q["right"]]
good = lambda q, l: 0 < place(P, q, l) <= 5
rank = {w: (sum(good(q, hits(q, w)) for q in BAR if q["right"]), round(sum(1 / x for q in BAR if q["right"] and (x := place(LIB, q, hits(q, w)))) / 13, 4)) for w in list(WAYS)[-4:]}
way = max(rank, key=rank.get)
v = []
for q in BAR:
    if (q["right"] and not any(p["lang"] == "en" and is_right(LIB, q, p["id"]) for p in LIB)) or not M.ask[q["id"] + ".Latn"][0].size: continue
    l = M.list(q, "Latn", way); v.append((l[0][1], next((s for p, s in l[:5] if is_right(LIB, q, p)), None), bool(q["right"])))
b = bar(v); print("by the 20:", rank, "| way:", way, "| bar:", round(b, 3))
for i, name in ((True, "today"), (False, "any word")):
    w = {q["id"]: W.anew(q["ask"], i, share=0.0 if i else 0.69) for q in Q}
    j = {q["id"]: join(P, q, w[q["id"]], [hits(q, way, b)]) for q in Q}; free = {q["id"]: join(P, q, W.anew(q["ask"], i), [hits(q, way)]) for q in Q}
    print(name, "alone", sum(good(q, w[q["id"]]) for q in A), "| with meaning", sum(good(q, j[q["id"]]) for q in A), "| won", [q["id"] for q in A if good(q, j[q["id"]]) and not good(q, w[q["id"]])], "| nothing fits", sum(not j[q["id"]] for q in Q if not q["right"]), "of 10 | with no bar at all", sum(good(q, free[q["id"]]) for q in A))
print("meaning alone, no bar:", {w: [q["id"] for q in A if good(q, hits(q, w))] for w in rank})
