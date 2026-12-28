"""after.py S: looked at after the verdict, to see whether another bar or way would have saved it. Not part of the verdict."""
from judge import *
W, M = Words(P, title), Meaning(P, "code" if CODE else "lib")
A = [q for q in Q if q["right"]]
OPEN = {"Latn": -9, "Jpan": -9}
w = {q["id"]: (W.anew(q["ask"], True), W.anew(q["ask"], False)) for q in A}
good = lambda q, l: 0 < place(P, q, l) <= 5
print("no bar at all. by words alone right:", [sum(good(q, w[q["id"]][i]) for q in A) for i in (0, 1)], "(as today, any word)")
for way in WAYS:
    m = {q["id"]: M.both(q, way, OPEN) for q in A}
    line = [sum(good(q, turns(m[q["id"]])) for q in A)]
    for i in (0, 1):
        j = {q["id"]: good(q, join(P, q, w[q["id"]][i], m[q["id"]])) for q in A}
        line.append((sum(j.values()), "words lost", sum(good(q, w[q["id"]][i]) and not j[q["id"]] for q in A if q["kind"] in ("words", "with a name"))))
    at = sorted(place(P, q, turns(m[q["id"]])) or 9999 for q in A)
    print(way, "| alone", line[0], "| with today", line[1], "| with any word", line[2], "| middle place", at[len(at) // 2])
