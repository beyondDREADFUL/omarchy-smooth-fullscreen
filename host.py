#!/usr/bin/python3 -I
# Passes messages between the browser and the desktop's shell.
import os, socket, struct, sys, threading
s = socket.socket(socket.AF_UNIX); s.connect(os.environ["XDG_RUNTIME_DIR"] + "/smooth-fullscreen.sock")
def back():
    for line in s.makefile("rb"):
        line = line.strip(); sys.stdout.buffer.write(struct.pack("=I", len(line)) + line); sys.stdout.buffer.flush()
    os._exit(0)
threading.Thread(target=back, daemon=True).start()
while (h := sys.stdin.buffer.read(4)):
    s.sendall(sys.stdin.buffer.read(struct.unpack("=I", h)[0]).replace(b"\n", b" ") + b"\n")
