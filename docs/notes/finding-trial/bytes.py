"""bytes.py S compares one byte with four for each way of using Apple's models."""
from judge import *

limits = {"Latn": -9, "Jpan": -9}
answered = [q for q in Q if q["right"]]
models = [Meaning(LIB, "lib", one_byte=b) for b in (False, True)]
for way in WAYS:
    four, one = [[0 < place(P, q, turns(m.both(q, way, limits))) <= 5 for q in answered] for m in models]
    changed = [q["id"] for q, x, y in zip(answered, four, one) if x != y]
    print(way, "four", sum(four), "one", sum(one), "differ", changed)
