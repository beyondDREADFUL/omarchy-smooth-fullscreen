# steps.py name [x y] : which picture of the clip (STEPS=1) is on the screen in name.mp4, at a place of the 960x540 film
# that the video covers all the time. Prints how far each picture is from the one the clock asks for, in ms:
# 0 is where the video was before the key.
import subprocess, sys
name = sys.argv[1]; x, y = (int(n) for n in sys.argv[2:4]) if len(sys.argv) > 3 else (200, 150)
T = [float(t) for t in open(name + ".raw.t")]; K = float(open(name + ".keys").readline())
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", name + ".mp4", "-vf", f"crop=8:8:{x}:{y},scale=1:1,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
off = []; last = None; seen = 0
for t, v in zip(T, raw):
    n = round(v * 219 / 255 / 7) % 30 # full range grey, as ffmpeg gives it
    seen = n if last is None else seen + (n - last + 15) % 30 - 15 # it may go back too
    last = n; off.append(seen * 1000 / 60 - (t - T[0]))
before = sorted(o for t, o in zip(T, off) if t < K)[:]; zero = before[len(before) // 2] if before else 0
print(name.split("/")[-1], " ".join(f"{t - K:.0f}:{o - zero:+.0f}" for t, o in zip(T, off) if -40 < t - K < 2200))
jumps = [(b - a, t - K) for a, b, t in zip(off, off[1:], T[1:]) if t - K > 550] # what is more than the clock's own unevenness
print("   largest ahead", "%+.0f at %.0f" % max(jumps), " largest back", "%+.0f at %.0f" % min(jumps), " ahead in all", round(sum(j for j, _ in jumps if j > 25)))
