"""pieces.py S  -> S/run/{lib,code,ask}.in : one line of JSON for each piece"""
import json, re, sys, pathlib
import cut


def split(text, ja):
    most, size = (200, len) if ja else (120, lambda t: len(t.split()))
    out, held = [], ""
    for one in re.split(r"(?<=[.!?。])\s*(?=\S)|\n+", text) if ja else re.split(r"(?<=[.!?])\s+|\n+", text):
        if size(one) <= most:
            parts = [one]
        elif ja:
            parts = [one[i:i+most] for i in range(0, len(one), most)]
        else:
            words = one.split()
            parts = [" ".join(words[i:i+most]) for i in range(0, len(words), most)]
        for part in parts:
            if held and size(held) + size(part) > most:
                out.append(held)
                held = ""
            held = (held + ("" if ja else " ") + part).strip()
    return out + [held] if held else out


def go(name, passages):
    n = 0
    with open(S/"run"/f"{name}.in", "w") as f:
        for p in passages:
            head = "\n".join([p["page"] if p["lang"] == "code" else "", p["name"], *p["heads"]]).strip()
            for i, piece in enumerate(split(p["text"], p["lang"] == "ja")):
                f.write(json.dumps({"id": f"{p['id']}.{i}", "text": head + "\n" + piece, "model": "Jpan" if p["lang"] == "ja" else "Latn"}, ensure_ascii=False) + "\n")
                n += 1
    print(name, len(passages), "passages", n, "pieces")


if __name__ == "__main__":
    S = pathlib.Path(sys.argv[1])
    (S / "run").mkdir(exist_ok=True)
    for name in ("lib", "code"):
        with open(S / f"{name}.jsonl") as file:
            passages = [json.loads(line) for line in file]
            go(name, passages)
            if name == "lib":
                library = passages
    with open(S / "run/ask.in", "w") as f:
        for file in ("questions.jsonl", "for-the-bar.jsonl", "code-questions.jsonl"):
            for q in cut.questions(file):
                for m in ("Latn", "Jpan", "sentence"):
                    f.write(json.dumps({"id": f"{q['id']}.{m}", "text": q["ask"], "model": m}, ensure_ascii=False) + "\n")

    # The two extra looks at Apple's models used only English, or only the shop.
    with open(S / "run/lib.in") as pieces, open(S / "run/sent_en.in", "w") as f:
        for line in pieces:
            piece = json.loads(line)
            if library[int(piece["id"].split(".")[0])]["lang"] == "en":
                print(json.dumps(piece | {"model": "sentence"}, ensure_ascii=False), file=f)
    with open(S / "run/sentences.in", "w") as f:
        for p in library:
            if not p["page"].startswith("shop/"):
                continue
            sentences = re.split(r"(?<=[.!?])\s+|(?<=。)|\n+", p["text"])
            for i, sentence in enumerate(s for s in sentences if s.strip()):
                print(json.dumps({"id": f"{p['id']}.{i}", "text": p["name"] + ". " + sentence,
                                  "model": "Jpan" if p["lang"] == "ja" else "Latn"}, ensure_ascii=False), file=f)
