"""What programs on this Mac use, asked of the Mac itself. It only looks, and needs no package.

    uses.py web        the processes of web views that there are now, whoever they belong to
    uses.py 123 456    of each of these: memory as Activity Monitor shows it, the seconds that it
                       had a processor, and the bytes that it wrote to a disk

One line of JSON. A process that is gone is left out. The numbers come from `proc_pid_rusage`,
which `<libproc.h>` and `<sys/resource.h>` describe.
"""

import ctypes
import json
import subprocess
import sys

LIB = ctypes.CDLL("/usr/lib/libSystem.B.dylib")


class Uses(ctypes.Structure):
    """`struct rusage_info_v2`"""

    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [
        (name, ctypes.c_uint64)
        for name in (
            "user system idle_wakes wakes pageins wired resident footprint start exit"
            " child_user child_system child_idle_wakes child_wakes child_pageins child_elapsed"
            " bytes_read bytes_written"
        ).split()
    ]


class Timebase(ctypes.Structure):
    _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]


def uses(pid, tick):
    found = Uses()
    if LIB.proc_pid_rusage(pid, 2, ctypes.byref(found)) != 0:
        return None
    return {
        "pid": pid,
        "memory": found.footprint,
        "seconds": (found.user + found.system) * tick,
        "written": found.bytes_written,
        "wakes": found.wakes + found.idle_wakes,
    }


def web():
    lines = subprocess.run(
        ["/bin/ps", "-axo", "pid=,comm="], capture_output=True, text=True, check=True
    ).stdout.splitlines()
    for line in lines:
        pid, _, program = line.strip().partition(" ")
        name = program.rpartition("/")[2]
        if name.startswith("com.apple.WebKit."):
            # Those of the browser of the tests have one more word in their name.
            is_test = name.endswith(".Development")
            yield {"pid": int(pid), "kind": name.split(".")[3], "isTest": is_test}


def main(given):
    if given == ["web"]:
        return list(web())
    base = Timebase()
    LIB.mach_timebase_info(ctypes.byref(base))
    tick = base.numer / base.denom / 1e9
    return [one for pid in given if (one := uses(int(pid), tick))]


print(json.dumps(main(sys.argv[1:])))
