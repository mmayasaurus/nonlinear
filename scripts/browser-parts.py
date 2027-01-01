"""Give the next longest file to the computer with the least work. See browser-part.sh."""
from collections import Counter, defaultdict
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

# [seconds, test count]. Until a full run includes both clock files, allow
# texts 4 × 45s for the letter runs, 9 × 15s for other slow cases and 11 × 5s.
# Timeline has 43 ordinary cases at 3s and two slow ones at 9s.
times = Path(__file__).with_name("browser-seconds.json")
playwright = ["npx", "--no", "--", "playwright", "test"]
# A test that measures, or that a busy computer can upset.
timed = r"@clock|[0-9] ms|5,000|(^|[ /])(press|real-clock|long-files|chat-places|timeline|map|parts|issue|texts)\.spec"


def location(test):
    _, where, title = test.split(" › ", 2)
    file, line, _ = where.rsplit(":", 2)
    return file.removeprefix("tests/"), int(line), title


def refresh():
    # The list reporter, with or without GitHub's timestamps and colors.
    log = re.sub(r"\x1b\[[0-9;]*m", "", sys.stdin.read())
    if re.match(r"\s*\[\s*\[", log):
        rows = json.loads(log)
    else:
        rows = (
            (float(took) * {"ms": .001, "s": 1, "m": 60}[unit], file, line, title)
            for file, line, title, took, unit in re.findall(
                r"\[webkit\] › (.*?\.spec\.ts):(\d+):\d+ › (.*?) \(([\d.]+)(ms|s|m)\)\s*$", log, re.M
            )
        )
    # A loop can put several tests on one line. Keep the last try of each.
    last = defaultdict(dict)
    for took, file, line, title in rows:
        title = re.sub(r" \(retry #\d+\)$", "", title).removesuffix(" @clock")
        last[file.removeprefix("tests/")][int(line), title] = took
    if not last:
        sys.exit("No browser times found. Give the log of a full run.")

    os.environ.pop("NO_EXTRA_LOOKS", None)
    expected = defaultdict(set)
    for test in listed():
        file, line, title = location(test)
        expected[file].add((line, title))
    seconds = json.loads(times.read_text())
    updated = 0
    for file, attempts in sorted(last.items()):
        if attempts.keys() != expected[file]:
            print(f"Keeping the old time of {file}. The log doesn't match its full list.")
            continue
        seconds[file] = [max(1, round(sum(attempts.values()))), len(attempts)]
        updated += 1
    if not updated:
        sys.exit("No complete browser test file found. The times are unchanged.")
    lines = [f"  {json.dumps(file)}: {pair}" for file, pair in sorted(seconds.items())]
    times.write_text("{\n" + ",\n".join(lines) + "\n}\n")
    print(f"Updated the times of {updated} files in {times}.")


def listed(*args):
    out = subprocess.check_output([*playwright, "--list", "--pass-with-no-tests", *args], text=True)
    tests = [line.strip() for line in out.splitlines() if line.startswith("  [webkit] › ")]
    if not re.search(rf"^Total: {len(tests)} tests? in ", out, re.M):
        sys.exit("Could not read Playwright’s list of tests.")
    return tests


def with_server(file, tests):
    # Playwright's own test and planning.ts have no server. Some files use
    # nonlinear.ts for both kinds. Leave out tests taking just a page or no
    # fixtures. Keep the browser that checks the window closed, with its serial group.
    source = (Path("tests") / file).read_text()
    if "/nonlinear.ts'" in source:
        if "test.before" in source or "test.after" in source:
            return tests
        lines = source.splitlines()
        plain = (", async ({ page }) => {", ", () => {")
        return [t for t in tests if not lines[t[2] - 1].endswith(plain)]
    if re.search(r"^import \{[^}]*\btest(?=,| \})[^}]*\} from '(@playwright/test|\./planning\.ts)'", source, re.M):
        return []
    return tests  # An unfamiliar fixture gets the full run.


def divide(count, tests, clock):
    seconds = json.loads(times.read_text())
    average = sum(total for total, _ in seconds.values()) / len(seconds)
    workers = int(os.getenv("WORKERS", "1"))
    files = defaultdict(list)
    omitted = Counter()
    for test in tests:
        file, line, _ = location(test)
        group = "clock" if test in clock else "look" if file.endswith("look.spec.ts") else "rest"
        files[file].append((group, test, line))

    jobs = []
    for file, tests in files.items():
        if file == "texts.spec.ts" and os.getenv("NO_TEXTS") == "true":
            omitted["long texts"] += len(tests)
            continue
        if file not in seconds:
            print(f"Warning: no time for {file}. Using the average file time.", file=sys.stderr)
        total, measured = seconds.get(file, (average, len(tests)))
        each = total / measured
        if os.getenv("NO_GALLERY") == "true":
            keep = with_server(file, tests)
            omitted["pages without the server"] += len(tests) - len(keep)
            tests = keep
        if tests:
            cost = sum(each if group == "clock" else each / workers for group, _, _ in tests)
            jobs.append((cost, file, tests))

    if os.getenv("NO_EXTRA_LOOKS") == "true":
        print("Leaving out extra colors and intermediate layouts. Keeping the usual and hardest layouts.")
    for why, n in omitted.items():
        print(f"Left out {n} tests of {why}.")

    parts = [defaultdict(list) for _ in range(count)]
    loads = [0] * count
    for cost, _, tests in sorted(jobs, reverse=True):
        i = loads.index(min(loads))
        loads[i] += cost
        for group, test, _ in tests:
            parts[i][group].append(test)
    return parts


def main():
    if sys.argv[1:] == ["--refresh"]:
        return refresh()
    check = sys.argv[1] == "--check"
    if check:
        part, count = 1, int(sys.argv[2]) if len(sys.argv) > 2 else 8
        # Always prove the whole suite, including what a pull request may leave out.
        for flag in ("NO_TEXTS", "NO_GALLERY", "NO_EXTRA_LOOKS"):
            os.environ.pop(flag, None)
    elif re.fullmatch(r"[1-9]\d*/[1-9]\d*", sys.argv[1]):
        part, count = map(int, sys.argv[1].split("/"))
    else:
        sys.exit("Give a part such as 3/8.")
    if not 1 <= part <= count:
        sys.exit("There is no such browser part.")
    tests = listed()
    if not tests:
        sys.exit("Playwright found no browser tests.")
    # Playwright matches the tags too, which --list alone does not print.
    clock = set(listed("--grep", timed))
    if not clock.issubset(tests):
        sys.exit("The list of browser tests changed while dividing it.")
    parts = divide(count, tests, clock)
    if check:
        want = Counter(tests)
        got = Counter(test for groups in parts for tests in groups.values() for test in tests)
        if got != want or max(got.values()) != 1:
            sys.exit(f"Missing tests: {want - got}\nExtra tests: {got - want}")
        with TemporaryDirectory() as folder:
            path = Path(folder) / "tests"
            path.write_text("\n".join(got))
            if Counter(listed("--test-list", str(path))) != want:
                sys.exit("Playwright did not select every test from the lists.")
        print(f"All {len(want)} browser tests are in exactly one of {count} parts.")
        return
    for group in ["look", "rest", "clock"]:
        tests = parts[part - 1][group]
        print(f"Part {part}/{count}, {group}: {len(tests)} tests.")
        Path(f"node_modules/.browser-{part}-{group}").write_text("\n".join(tests))


if __name__ == "__main__":
    main()
