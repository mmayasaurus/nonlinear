"""score.py S [code] evaluates both widths of EmbeddingGemma 2 and both sizes of a number."""
from judge import *

WAY = "1 all"
OPEN = {"Latn": -9, "Jpan": -9}


def threshold(model):
    # All languages share one list. The other list stays empty.
    values = []
    for q in BAR:
        hits = model.list(q, "Latn", WAY)
        assert np.all(np.isfinite([s for p, s in hits]))
        right = next((s for p, s in hits[:5] if is_right(LIB, q, p)), None)
        values.append((hits[0][1], right, bool(q["right"])))
    assert len(values) == 20 and sum(x[2] for x in values) == 13
    limit = bar(values)
    print("calibration", width, limit, sum(v is not None and v >= limit for _, v, y in values if y),
          sum(u < limit for u, v, y in values if not y))
    return {"Latn": limit, "Jpan": -9}


def cell(q, hits):
    if q["right"]:
        return place(P, q, hits) or "-"
    return "hits" if hits else "nothing"


def good(v):
    return (isinstance(v, int) and 1 <= v <= 5) or v == "nothing"


W = Words(LIB, lambda p: " ".join([p["name"], *p["heads"]]))
share = word_share(W)
print("share for any word:", share)
if CODE:
    W = Words(P, title)
what = "code" if CODE else "lib"
saved, words = {}, {}
for q in Q:
    today = W.anew(q["ask"], True)
    any_ = W.anew(q["ask"], False, share=share)
    words[q["id"]] = (today, any_)
    saved[q["id"]] = {"ask": q["ask"], "kind": q["kind"], "today": cell(q, today),
                      "any": cell(q, any_), "unlimited": cell(q, W.anew(q["ask"], False))}

for width in (256, 768):
    library = Meaning(LIB, "lib", width=width)
    cutoffs = threshold(library)
    for b in (4, 1):
        key = f"{width}-{b}"
        model = library if not CODE and b == 4 else Meaning(P, what, one_byte=b == 1, width=width)
        for q in Q:
            today, any_ = words[q["id"]]
            row = saved[q["id"]]
            m = model.both(q, WAY, cutoffs)
            if b == 4:
                all_hits = turns(model.both(q, WAY, OPEN))
                first = P[all_hits[0]]
                row[key + "first"] = first["name"] if CODE or first["page"].startswith("shop/") else first["page"].split("/")[-1]
                row[key + "open"] = cell(q, all_hits)
            row[key] = cell(q, turns(m))
            row[key + "today"] = cell(q, join(P, q, today, m))
            row[key + "any"] = cell(q, join(P, q, any_, m))
        print("Width", width, "bytes", b, "bar", cutoffs["Latn"])
        kinds = dict.fromkeys(q["kind"] for q in Q)
        for col in ("today", "any", key, key + "today", key + "any"):
            print(col, [sum(good(v[col]) for v in saved.values() if v["kind"] == kind) for kind in kinds])
        for col in ("today", "any"):
            for direction in (True, False):
                print(col, "won" if direction else "lost",
                      [k for k, v in saved.items() if good(v[key + col]) == direction and good(v[col]) != direction])
        if b == 1:
            for col in ("", "today", "any"):
                print("byte changes", col,
                      [k for k, v in saved.items() if good(v[key + col]) != good(v[f"{width}-4{col}"])])
(S / f"{what}-results.json").write_text(json.dumps(saved, ensure_ascii=False, indent=2))
