# still.py name x y w h : how much each picture of name.mp4 differs from its last one, in that part of the 960x540 film (STILL=1).
import subprocess, sys
name = sys.argv[1]; x, y, w, h = (int(n) for n in sys.argv[2:6])
T = [float(t) for t in open(name + ".raw.t")]; K = float(open(name + ".keys").readline())
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", name + ".mp4", "-vf", f"crop={w}:{h}:{x}:{y},format=rgb24", "-f", "rawvideo", "-"], capture_output=True).stdout
n = w * h * 3; F = [raw[i:i + n] for i in range(0, len(raw) - n + 1, n)]; end = F[-1]
mean = lambda f: sum(f[::7]) / len(f[::7])
print(name.split("/")[-1], " ".join(f"{t - K:.0f}:{sum(abs(a - b) for a, b in zip(f[::7], end[::7])) / len(f[::7]):.1f}/{mean(f) - mean(end):+.1f}" for t, f in zip(T, F) if t - K > 700))
