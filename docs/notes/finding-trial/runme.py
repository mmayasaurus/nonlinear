"""runme.py S MODEL: ask the local server for the numbers used by score.py."""
import base64, http.client, json, os, secrets, socket, struct, subprocess, sys, time
from pathlib import Path

S = Path(sys.argv[1])


def inputs(name):
    if name == "ask":
        for line in open(S / "run/ask.in"):
            a = json.loads(line)
            if a["model"] == "Latn":  # one question for all languages
                yield a["id"], "task: search result | query: " + a["text"]
        return
    pages = [json.loads(line) for line in open(S / f"{name}.jsonl")]
    for line in open(S / "run" / f"{name}.in"):
        a = json.loads(line)
        p = pages[int(a["id"].split(".")[0])]
        heads = [p["page"] if name == "code" else "", p["name"], *p["heads"]]
        head = "\n".join(heads).strip() + "\n"
        assert a["text"].startswith(head)
        yield a["id"], "title: " + (" ".join(heads).strip() or "none") + " | text: " + a["text"][len(head):]


def measure(name):
    pieces = list(inputs(name))
    began = time.monotonic()
    step = 1 if name == "ask" else 16
    with open(S / "run" / f"{name}.out", "w") as f:
        for i in range(0, len(pieces), step):
            batch = pieces[i:i + step]
            body = json.dumps({"input": [s for _, s in batch]})
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
            try:
                connection.request("POST", "/v1/embeddings", body,
                                   {"Content-Type": "application/json", "Authorization": "Bearer " + key})
                reply = connection.getresponse()
                if reply.status != 200:
                    sys.exit(f"Check the server log. The request for {name} at {i} returned {reply.status}.")
                data = json.loads(reply.read())["data"]
            finally:
                connection.close()
            assert len(data) == len(batch)
            for j, row in enumerate(data):
                v = row["embedding"]
                assert row["index"] == j and len(v) == 768 and abs(sum(x*x for x in v) - 1) < 1e-4
                encoded = base64.b64encode(struct.pack("<768f", *v)).decode()
                print(batch[j][0], 0, 0, encoded, file=f)
    print(name, len(pieces), "pieces, seconds", time.monotonic() - began, flush=True)


with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
cmd = ["llama-server", "--offline", "--host", "127.0.0.1", "--port", str(port),
       "--embedding", "--model", sys.argv[2], "--pooling", "mean", "--device", "none",
       "--gpu-layers", "0", "--no-op-offload", "--threads", "4", "--threads-batch", "4",
       "--threads-http", "1", "--parallel", "1", "--no-webui", "-c", "8192", "-b", "2048",
       "-ub", "2048", "--api-key-file", "/dev/fd/0"]
key = secrets.token_hex(32)
log = S / "server.log"
with log.open("w") as output:
    server = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=output, stderr=subprocess.STDOUT,
                              env={"PATH": os.environ["PATH"], "HOME": str(S.resolve()), "TMPDIR": str(S.resolve())})
try:
    server.stdin.write((key + "\n").encode())
    server.stdin.close()
    until = time.monotonic() + 90
    while server.poll() is None and time.monotonic() < until:
        if f"listening on http://127.0.0.1:{port}" in log.read_text():
            break
        time.sleep(0.1)
    else:
        sys.exit(f"The server did not start. Check {log}.")
    for name in ("ask", "lib", "code"):
        measure(name)
finally:
    if server.poll() is None:
        server.terminate()
    server.wait()
