"""Cuts the library into passages, and checks that each question points at one.
python3 cut.py REPO OUT.jsonl CODE.jsonl    the public texts of COMMIT and the shop, and the code
"""
import json, pathlib, re, subprocess, sys

COMMIT = "6f20fc5a"  # the library: every .md of the project as it was then
HERE = pathlib.Path(__file__).parent
MOST = 300  # words in a passage
JAPANESE = r"\u3040-\u30ff\u3400-\u9fff"
CJK = re.compile(f"[{JAPANESE}]")
WORD = re.compile(rf"[{JAPANESE}]|[^\s{JAPANESE}]+")


def git(repo, *what):
    return subprocess.run(["git", "-C", repo, *what], capture_output=True, text=True, check=True).stdout


def half_words(text):  # Keep odd Japanese characters until the blocks have been joined.
    return 2 * len(CJK.sub(" ", text).split()) + len(CJK.findall(text))


def size(text):
    return half_words(text) // 2


def pieces(block):
    """A block that is too long: rows and lines of code stay whole, then sentences, then words."""
    if size(block) <= MOST:
        return [block]
    rows = block.split("\n") if block.lstrip().startswith(("|", "```", "- ", "1. ")) else [block]
    out = []
    for row in rows:
        for one in [row] if size(row) <= MOST else re.split(r"(?<=[.!?。])\s+", row):
            # Keep the original cuts where they fit. A run without spaces
            # can still be hundreds of words long.
            words = one.split(" ")
            chunks = [one] if size(one) <= MOST else [
                " ".join(words[i:i + MOST]) for i in range(0, len(words), MOST)]
            for chunk in chunks:
                if size(chunk) <= MOST:
                    out.append(chunk)
                    continue
                start = count = 0
                for token in WORD.finditer(chunk):
                    weight = 1 if CJK.match(token[0]) else 2
                    if count + weight > 2 * MOST:
                        out.append(chunk[start:token.start()].rstrip())
                        start, count = token.start(), 0
                    count += weight
                out.append(chunk[start:])
    return out


def passages(page, text):
    """What stands under one heading, joined up to 300 words."""
    name, heads, blocks, fenced, out = None, {}, [[]], False, []

    def close():
        held, count = [], 0
        for block in [p for b in blocks if b for p in pieces("\n".join(b))]:
            length = half_words(block)
            if held and (count + length) // 2 > MOST:
                out.append((list(heads.values()), "\n\n".join(held)))
                held, count = [], 0
            held.append(block)
            count += length
        if held:
            out.append((list(heads.values()), "\n\n".join(held)))
        blocks[:] = [[]]

    for line in text.split("\n"):
        if line.startswith("```"):
            fenced = not fenced
        head = None if fenced else re.match(r"(#{1,6}) (.*)", line)
        if head:
            close()
            level = len(head[1])
            if name is None:
                name = head[2]
            else:
                heads = {k: v for k, v in heads.items() if k < level} | {level: head[2]}
        elif not line.strip() and not fenced:
            blocks.append([])
        else:
            blocks[-1].append(line)
    close()
    return [{"page": page, "name": name or page, "heads": h, "text": t} for h, t in out]


def library(repo):
    out = []
    for path in git(repo, "ls-tree", "-r", "--name-only", COMMIT).splitlines():
        if path.endswith(".md"):
            out += [p | {"lang": "en"} for p in passages(path, git(repo, "show", f"{COMMIT}:{path}"))]
    for file in sorted(HERE.glob("shop-*.md")):
        lang = file.stem.split("-")[1]
        for page in re.split(r"(?m)^(?=# )", file.read_text())[1:]:
            name = page.split("\n", 1)[0][2:]
            out += [p | {"lang": lang} for p in passages(f"shop/{name}", page)]
    return [p | {"id": i} for i, p in enumerate(out)]


def code(repo):
    """One passage for each function or type of this project: its comment, its first line, its body."""
    out, item = [], re.compile(
        r"^( *)(?:pub(?:\([a-z ]+\))? |export |default |const |async )*(fn|struct|enum|trait|function|class|interface|type|const) (\w+)")
    for path in git(repo, "ls-tree", "-r", "--name-only", COMMIT, "--", "crates", "web/src").splitlines():
        if not path.endswith((".rs", ".ts", ".tsx")) or re.search(r"_tests?\.|/tests/|\.test\.", path):
            continue
        lines = git(repo, "show", f"{COMMIT}:{path}").split("\n")
        for i, line in enumerate(lines):
            found = item.match(line)
            if not found or (found[2] == "const" and not re.search(r"=> |=>$|function", line)):
                continue
            first, last = i, i
            while first and re.match(r" *(//|#\[|\*|/\*)", lines[first - 1]):
                first -= 1
            end = line.partition(" //")[0].rstrip()
            # In these TypeScript files aliases and arrows often end without a semicolon.
            inline = end.endswith((";", "}"))
            if not path.endswith(".rs") and found[2] in ("type", "const"):
                inline = not end.endswith(("{", "(", "[", "=", "=>", "&", "|", ","))
            if not inline:
                closing = (found[1] + "}", found[1] + ")")
                while last + 1 < len(lines) and not lines[last].startswith(closing) and last - i < 400:
                    last += 1
            out.append({"id": len(out), "page": path, "name": found[3], "heads": [], "lang": "code",
                        "text": "\n".join(lines[first:last + 1])})
    return out


def is_right(passage, right):
    """`page` is the whole name, or * for any. `has` stands in the passage, in one line."""
    if "file" in right:
        return (right["file"], right["name"]) == (passage["page"], passage["name"])
    return right["page"] in ("*", passage["page"]) and right["has"] in " ".join(passage["text"].split())


def questions(name):
    return [json.loads(line) for line in (HERE / name).read_text().splitlines() if line.strip()]


if __name__ == "__main__":
    missing = False
    for out, all_, files in ((sys.argv[2], library(sys.argv[1]), ["questions.jsonl", "for-the-bar.jsonl"]),
                             (sys.argv[3], code(sys.argv[1]), ["code-questions.jsonl"])):
        pathlib.Path(out).write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in all_))
        print(len(all_), "passages,", len({p["page"] for p in all_}), "pages,", sum(size(p["text"]) for p in all_), "words")
        for q in [q for file in files for q in questions(file)]:
            for right in q["right"]:
                if not any(is_right(p, right) for p in all_):
                    print("Check the missing answer for", q["id"], right, file=sys.stderr)
                    missing = True
    if missing:
        sys.exit(1)
