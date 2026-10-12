"""Exercise the real Node readline gate with a pseudo-terminal and fake model."""
import os
import pty
import select
import subprocess
import sys
import time

master, slave = pty.openpty()
node, script, answer = sys.argv[1:]
proc = subprocess.Popen([node, script, "prompt"], stdin=slave, stdout=slave, stderr=slave, close_fds=True)
os.close(slave)
text = b""
sent_request = sent_answer = False
deadline = time.monotonic() + 3
try:
    while time.monotonic() < deadline:
        if select.select([master], [], [], 0.05)[0]:
            try:
                chunk = os.read(master, 65536)
            except OSError:
                break
            if not chunk:
                break
            text += chunk
        if not sent_request and b"What do you want to work on?" in text:
            os.write(master, b"Repair the requested controls\n")
            sent_request = True
        if not sent_answer and b"Authorize this prompt for handoff?" in text:
            os.write(master, b"\x04" if answer == "EOF" else answer.encode() + b"\n")
            sent_answer = True
        if proc.poll() is not None:
            continue  # drain the remaining PTY output before it closes
    if proc.poll() is None:
        proc.kill()
        raise RuntimeError("interactive authorization exceeded the test deadline")
    if not sent_request or not sent_answer or proc.returncode != 0:
        raise RuntimeError("interactive authorization did not complete cleanly")
finally:
    os.close(master)
    proc.wait()
print(text.decode(errors="replace"))
