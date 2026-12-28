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


ITEM = re.compile(
    r"^( *)(?:pub(?:\([a-z ]+\))? |export |default |const |async )*(fn|struct|enum|trait|function|class|interface|type|const) (\w+)")


def problems(passages):
    """Check the cut itself, independently of the search for the end."""
    for p in passages:
        lines = p["text"].splitlines()
        declarations = [m for line in lines if (m := ITEM.match(line))]
        first = declarations[0]
        label = f"{p['page']}:{p['name']}"
        end = lines[-1].partition(" //")[0].rstrip()
        if first[2] in ("fn", "function"):
            # A trait signature or an overload need not have a body.
            opened = any(line.partition(" //")[0].rstrip().endswith("{") for line in lines)
            if (opened and not end.endswith(("}", "};"))) or (first[2] == "fn" and not end.endswith(("}", ";"))):
                yield f"{label} has no body"
        elif first[2] == "const" and end.endswith(("=>", "{", "(", "[")):
            yield f"{label} has no body"
        for other in declarations[1:]:
            if other[1] == first[1]:
                yield f"{label} also starts {other[3]}"


def code(repo):
    """One passage for each function or type of this project: its comment, its first line, its body."""
    out = []
    for path in git(repo, "ls-tree", "-r", "--name-only", COMMIT, "--", "crates", "web/src").splitlines():
        if not path.endswith((".rs", ".ts", ".tsx")) or re.search(r"_tests?\.|/tests/|\.test\.", path):
            continue
        lines = git(repo, "show", f"{COMMIT}:{path}").split("\n")
        for i, line in enumerate(lines):
            found = ITEM.match(line)
            if not found:
                continue
            indent, kind, name = found.groups()
            end = line.partition(" //")[0].rstrip()
            if kind == "type" and end.endswith(",") and "=" not in end:
                continue  # A name in a TypeScript import.
            if kind == "const" and not re.search(r"=>|function", line):
                if path.endswith(".rs") or not end.endswith(("= (", "= async (")):
                    continue
                # An arrow inside JSX does not make the surrounding value a function.
                close = next((r for r in lines[i + 1:] if r.startswith(indent + ")")), "")
                if "=>" not in close:
                    continue
            first, last = i, i
            while first and re.match(r" *(//|#\[|\*|/\*)", lines[first - 1]):
                first -= 1
            if path.endswith(".rs"):
                # A closing parenthesis may introduce a return type or a where clause.
                if not end.endswith((";", "}")):
                    for last in range(i + 1, len(lines)):
                        if lines[last].startswith(indent + "}"):
                            break
                        if lines[last].startswith(indent + ")") and lines[last].rstrip().endswith(";"):
                            break
            elif path.startswith("web/src/wire/"):
                # Generated fields have no indentation. The type ends at its semicolon.
                while last + 1 < len(lines) and not lines[last].rstrip().endswith(";"):
                    last += 1
            else:
                # A parameter list, type or arrow can continue after a closing delimiter.
                # In these files the body is indented and its end lines up with its start.
                continued = tuple(indent + c for c in " })]{")
                while last + 1 < len(lines):
                    row = lines[last + 1]
                    if row.strip() and not row.startswith(continued):
                        break
                    last += 1
                while last > i and not lines[last].strip():
                    last -= 1
            out.append({"id": len(out), "page": path, "name": name, "heads": [], "lang": "code",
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
        if "code-questions.jsonl" in files:
            for problem in problems(all_):
                print("Check the cut:", problem, file=sys.stderr)
                missing = True
        pathlib.Path(out).write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in all_))
        print(len(all_), "passages,", len({p["page"] for p in all_}), "pages,", sum(size(p["text"]) for p in all_), "words")
        for q in [q for file in files for q in questions(file)]:
            for right in q["right"]:
                if not any(is_right(p, right) for p in all_):
                    print("Check the missing answer for", q["id"], right, file=sys.stderr)
                    missing = True
    if missing:
        sys.exit(1)
