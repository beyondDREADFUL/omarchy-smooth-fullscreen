# sheet.py name : name.raw -> name.png (every STEP-th picture after the first key, with its time) and name.mp4
import sys,subprocess,os
n=sys.argv[1]; T=[float(x) for x in open(n+'.raw.t')]; K=[float(x) for x in open(n+'.keys')]; N=960*540*4
g=[b-a for a,b in zip(T,T[1:])]
p=subprocess.run([*'ffmpeg -v error -y -f rawvideo -pix_fmt bgr0 -s 960x540 -r 60 -i'.split(),n+'.raw',*'-c:v libx264 -preset veryfast -crf 16 -pix_fmt yuv420p'.split(),n+'.mp4'])
i=next((i for i,t in enumerate(T) if t>=K[0]),0); pick=[i+k*2 for k in range(30) if i+k*2<len(T)]
f=open(n+'.raw','rb'); d=b''
for k in pick: f.seek(k*N); d+=f.read(N)
subprocess.run([*f'ffmpeg -v error -y -f rawvideo -pix_fmt bgr0 -s 960x540 -i - -vf scale=384:216,tile=5x{(len(pick)+4)//5}:padding=4 -frames:v 1'.split(),n+'.png'],input=d)
os.remove(n+'.raw'); print(os.path.basename(n),len(T),'frames','late',sum(x>25 for x in g),'max gap',round(max(g)),'sheet ms after key',[round(T[k]-K[0]) for k in pick][::5])
