"""validation.py S [code] checks the first five against higher precision."""
from judge import *

for width in (256, 768):
    for rounded in (False, True):
        model = Meaning(P, "code" if CODE else "lib", one_byte=rounded, width=width)
        table, ids, _ = model.table("Latn", "1 all")
        assert len(ids) == len(P)
        assert np.allclose(np.linalg.norm(table, axis=1), 1, atol=1e-5)
        worst = 0
        for q in Q + ([] if CODE else BAR):
            a = unit(model.ask[q["id"] + ".Latn"][0])
            if rounded:
                a = unit(byte(a))
            with np.errstate(all="ignore"):
                scores = table @ a
            check = np.einsum("ij,j->i", table, a, dtype=np.float64)
            assert np.all(np.isfinite(scores)) and np.all(np.abs(scores) <= 1.000001)
            worst = max(worst, np.max(abs(scores - check)))
            assert np.array_equal(np.argsort(-scores)[:5], np.argsort(-check)[:5]), q["id"]
        print("code", CODE, "width", width, "rounded", rounded, "max gap", worst)
