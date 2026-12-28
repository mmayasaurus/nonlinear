"""render.py S [APPLE]: make S/results.md from the runs of score.py and, if given, show.py."""
import json, sys
from pathlib import Path

folder = Path(sys.argv[1])
apple = Path(sys.argv[2]) if len(sys.argv) > 2 else None
sets = {name: json.loads((folder / f"{name}-results.json").read_text()) for name in ("lib", "code")}
assert [len(s) for s in sets.values()] == [60, 30]


def good(place):
    return place == "nothing" or isinstance(place, int) and 1 <= place <= 5


def line(values):
    return "| " + " | ".join(map(str, values)) + " |"


def row(key, values):
    out = [key, values["ask"], values["today"], values["any"]]
    for n in (256, 768):
        base = f"{n}-4"
        out.append(values[base])
        for name in ("today", "any"):
            val = values[base + name]
            if good(val) != good(values[name]):
                val = f"**{val}**" if good(val) else f"*{val}*"
            out.append(val)
    return line(out)


with (folder / "code.jsonl").open() as code:
    count = sum(1 for line in code if line.strip())
out = ["# Each question, and where its right passage stood", "",
       'The first right passage has to be among the first five. “-” means it was missing from the list. For a question without an answer, only “nothing” counts.', "",
       f"The word and EmbeddingGemma 2 results for code use {count:,} passages.", "",
       "## With the limits used for the verdict", "",
       "“Today” asks for every word. “Any” uses the 0.69 limit. The numbers 256 and 768 mean EmbeddingGemma 2 alone at that width. In the joined columns **bold** marks a win over those words alone and *italics* a loss. The same limits apply to the code.", ""]
for title, subset in zip(["The 60 questions", "The 30 about the code"], sets.values()):
    out.extend(["### " + title, "", line(["", "Question", "Today", "Any", "256", "Today + 256", "Any + 256", "768", "Today + 768", "Any + 768"]), "|" + 10 * "---|"])
    out.extend(row(k, v) for k, v in subset.items())
    out.append("")
out.extend(["## Looked at afterwards", "",
            "Without the limits, “Any word” needs just one word. Each model stands alone, with up to 50 hits from each list. Apple has two lists, dealt out in turns, and EmbeddingGemma 2 has one. “First” names the page, function or type at the top of the results. These places do not decide the verdict.", ""])
titles = ["The 60 without limits (a: the page's words, b: other words, c: another language, d: no answer)",
          "The 30 about the code without limits (n: with a name, m: without)"]
for title, (name, subset) in zip(titles, sets.items()):
    out.extend(["### " + title, ""])
    if apple and (apple / f"{name}.jsonl").read_bytes() != (folder / f"{name}.jsonl").read_bytes():
        out.extend(["Only the two Apple columns here use the original cut. The other columns use the corrected cut.", ""])
    columns = json.loads((apple / f"{name}-apple.json").read_text()) if apple else {}
    header = ["", "Question", "As today", "Any word"] + (["Apple", "First"] if apple else [])
    header += ["256", "First", "768", "First"]
    out.extend([line(header), "|" + "---|" * len(header)])
    for k, v in subset.items():
        fields = [k, v["ask"], v["today"], v["unlimited"]]
        if apple:
            fields.extend(columns[k])
        out.append(line(fields + [v[f"{w}-4{col}"] for w in (256, 768) for col in ("open", "first")]))
    out.append("")
(folder / "results.md").write_text("\n".join(out))
