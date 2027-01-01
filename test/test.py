"""python3 -I test/test.py: the limits of host.py, what setup may touch, and worker.mjs."""
import re, json, os, socket, struct, subprocess, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
UP = os.path.dirname(HERE)
tmp = tempfile.mkdtemp()

# ---- host.py
server = socket.socket(socket.AF_UNIX); server.bind(tmp + "/smooth-fullscreen.sock"); server.listen(4); server.settimeout(5)
def pack(data): return struct.pack("=I", len(data)) + data
class Host:
    def __enter__(self):
        self.p = subprocess.Popen([UP + "/host.py"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env={**os.environ, "XDG_RUNTIME_DIR": tmp})
        self.shell = server.accept()[0]; self.shell.settimeout(5); self.lines = self.shell.makefile("rb")
        assert json.loads(self.lines.readline()) == {"browser": os.getpid()}
        return self
    def say(self, data): self.p.stdin.write(data); self.p.stdin.flush()
    def __exit__(self, *_): self.p.kill(); self.p.communicate(); self.shell.close()
    def ends(self): return self.p.wait(5) is not None and self.lines.read() == b""
with Host() as h:
    h.say(pack('{"op": "enter",\n "a": "æ"}'.encode())); got = h.lines.readline()
    assert json.loads(got) == {"op": "enter", "a": "æ"} and got.isascii() and got.count(b"\n") == 1
    h.shell.sendall(b'{"op": "covered"}\n')
    assert json.loads(h.p.stdout.read(struct.unpack("=I", h.p.stdout.read(4))[0])) == {"op": "covered"}
    h.p.stdin.close(); assert h.ends()
for bad in (struct.pack("=I", 2**32 - 1), pack(b'{"a": "' + b"x" * 4000 + b'"}'), pack('{"a": "'.encode() + "æ".encode() * 900 + b'"}'), pack(b"[1]"), pack(b"nonsense"), pack(b'{"browser": 1}'), pack(b'{"a": NaN}')):
    with Host() as h: h.say(bad); assert h.ends(), bad[:30]
with Host() as h: # a shell that never ends its line
    try: h.shell.sendall(b"x" * 100000)
    except OSError: pass
    assert h.p.wait(5) is not None and h.p.stdout.read() == b""
print("ok    host.py: small messages only, and it says whose browser it is")

# ---- setup
config, home, bin = tmp + "/config", tmp + "/home", tmp + "/bin"; os.makedirs(bin); os.makedirs(home)
with open(bin + "/hyprctl", "w") as f: f.write('#!/bin/sh\necho "$@" >> %s/hyprctl.log\n' % tmp)
os.chmod(bin + "/hyprctl", 0o755)
def setup(*a): return subprocess.run(["bash", UP + "/setup", *a], capture_output=True, text=True, env={**os.environ, "HOME": home, "XDG_CONFIG_HOME": config, "PATH": bin + ":" + os.environ["PATH"]}).stderr
def file(b): return f"{config}/{b}/NativeMessagingHosts/smooth_fullscreen.json"
def ff_file(): return home + "/.mozilla/native-messaging-hosts/smooth_fullscreen.json"
def put(b, text): os.makedirs(os.path.dirname(file(b)), exist_ok=True); open(file(b), "w").write(text)
def put_ff(text): os.makedirs(os.path.dirname(ff_file()), exist_ok=True); open(ff_file(), "w").write(text)
def text(p): return open(p).read()
os.makedirs(config + "/chromium")
setup(); new = json.loads(text(file("chromium")))
assert new["path"] == UP + "/host.py" and os.listdir(os.path.dirname(file("chromium"))) == ["smooth_fullscreen.json"] and not os.path.exists(config + "/vivaldi")
assert not os.path.exists(ff_file()) # no Zen or Firefox profile yet
for folder in (home + "/.zen", config + "/mozilla/firefox", home + "/.mozilla/firefox"):
    os.makedirs(folder); setup(); assert os.path.exists(ff_file()), folder
    os.remove(ff_file()); os.rmdir(folder)
os.makedirs(config + "/zen")
setup(); zen = json.loads(text(ff_file()))
gecko = json.load(open(UP + "/browser/manifest-firefox.json"))["browser_specific_settings"]["gecko"]["id"]
assert zen["name"] == "smooth_fullscreen" and zen["type"] == "stdio" and zen["path"] == UP + "/host.py" and zen["allowed_extensions"] == [gecko]
assert os.listdir(os.path.dirname(ff_file())) == ["smooth_fullscreen.json"]
put("chromium", json.dumps({**new, "path": "/old/host.py"})); put_ff(json.dumps({**zen, "path": "/old/host.py"}))
assert setup() == "" and json.loads(text(file("chromium"))) == new and json.loads(text(ff_file())) == zen # one of an earlier version
other = json.dumps({**new, "allowed_origins": ["chrome-extension://" + "a" * 32 + "/"]})
put("net.imput.helium", other); put("vivaldi", "half a fi"); open(tmp + "/kept", "w").write(json.dumps(new) + " ")
os.makedirs(os.path.dirname(file("google-chrome"))); os.symlink(tmp + "/kept", file("google-chrome"))
os.makedirs(os.path.dirname(file("microsoft-edge"))); os.symlink(tmp + "/nowhere", file("microsoft-edge"))
os.makedirs(tmp + "/elsewhere"); os.makedirs(config + "/google-chrome-beta"); os.symlink(tmp + "/elsewhere", os.path.dirname(file("google-chrome-beta")))
def untouched():
    assert text(file("net.imput.helium")) == other and text(file("vivaldi")) == "half a fi" and text(tmp + "/kept") == json.dumps(new) + " " and os.path.islink(file("google-chrome"))
    assert os.path.islink(file("microsoft-edge")) and not os.path.exists(tmp + "/nowhere") and os.listdir(tmp + "/elsewhere") == []
said = setup(); assert said.count("left") == 5, said
untouched(); assert json.loads(text(ff_file())) == zen
setup("--remove"); untouched(); assert not os.path.exists(file("chromium")) and not os.path.exists(ff_file())
other_ff = json.dumps({**zen, "allowed_extensions": ["someone-else@example.com"]})
put_ff(other_ff); said = setup(); assert "left" in said and text(ff_file()) == other_ff
setup("--remove"); assert text(ff_file()) == other_ff # not ours: left alone
put_ff("half a fi"); setup("--remove"); assert text(ff_file()) == "half a fi"
os.remove(ff_file()); os.symlink(tmp + "/nowhere", ff_file()); assert "left" in setup(); assert not os.path.exists(tmp + "/nowhere")
os.remove(ff_file()); setup(); assert json.loads(text(ff_file())) == zen; setup("--remove"); assert not os.path.exists(ff_file())
print("ok    setup: writes and removes only its own files, whole")

# ---- the extension for Firefox and Zen
pack = tmp + "/firefox.zip"; subprocess.run([UP + "/browser/pack-firefox", pack], check=True)
def read(path): return open(f"{UP}/browser/{path}", "rb").read()
scripts = sorted(name for name in os.listdir(UP + "/browser/extension") if name.endswith(".js"))
with zipfile.ZipFile(pack) as z:
    assert sorted(z.namelist()) == sorted(["manifest.json", *scripts])
    assert z.read("manifest.json") == read("manifest-firefox.json") and all(z.read(name) == read("extension/" + name) for name in scripts)
ours, theirs = json.loads(read("extension/manifest.json")), json.loads(read("manifest-firefox.json"))
for part in ("version", "name", "description", "permissions", "content_scripts"): assert ours[part] == theirs[part], part
number = lambda version: [int(n) for n in version.split(".")]
assert number(ours["version"]) <= number(json.load(open(UP + "/manifest.json"))["version"]) # older if only the plugin has changed since
print("ok    extension: the one for Firefox is the same but for its manifest")
for addon in json.loads(read("updates-firefox.json"))["addons"].values():
    for update in addon["updates"]: # a fixed release and the hash of its file: Firefox refuses any other
        assert update["update_link"] == f"https://github.com/beyondDREADFUL/omarchy-smooth-fullscreen/releases/download/v{update['version']}/smooth-fullscreen-firefox.xpi"
        assert re.fullmatch("sha256:[0-9a-f]{64}", update["update_hash"])
print("ok    updates: every version names one release and the hash of its file")

subprocess.run(["rm", "-r", tmp])
sys.exit(subprocess.run(["node", HERE + "/worker.mjs"]).returncode)
