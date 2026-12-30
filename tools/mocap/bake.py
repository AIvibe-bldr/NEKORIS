# CMU の記録を、住人ふたりの骨格に写す。python3 bake.py <bvhdir> <out.bin>
import sys,json,struct; from bvh import *; import rigdump as rd
from scipy.spatial.transform import Rotation as Ro
SRC=sys.argv[1]; OUT=sys.argv[2]
MAP=dict(Hips='Hips',Spine='LowerBack',Spine1='Spine',Spine2='Spine1',Neck='Neck1',Head='Head')
for s in('Left','Right'):
    for a in('Shoulder','Arm','ForeArm','UpLeg','Leg','Foot'): MAP[s+a]=s+a
PAR=dict(Hips=None,Spine='Hips',Spine1='Spine',Spine2='Spine1',Neck='Spine2',Head='Neck')
for s in('Left','Right'): PAR.update({s+'Shoulder':'Spine2',s+'Arm':s+'Shoulder',s+'ForeArm':s+'Arm',s+'UpLeg':'Hips',s+'Leg':s+'UpLeg',s+'Foot':s+'Leg'})
ORDER=list(PAR); NEXT={'UpLeg':'Leg','Leg':'Foot','Arm':'ForeArm','ForeArm':'Hand'}
def arc(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); v=np.cross(a,b); c=a@b; K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3)+K+K@K/(1+c)
def yawof(R): f=R[:,:,2]; return np.unwrap(np.arctan2(f[:,0],f[:,2]))
def ry(a): return ax('Y',np.degrees(np.atleast_1d(a)))
def smooth(x,s):
    from scipy.ndimage import gaussian_filter1d; return gaussian_filter1d(x,s,axis=0,mode='nearest')
class Clip:
    def __init__(s,name,fps=30):
        J,dt,D=load(f'{SRC}/{name}.bvh'); s.J=J; D=D[1:]; s.R,s.P=fk(J,D[::int(round(1/dt/fps))]); s.fps=fps
        Z,s.P0=fk(J,np.zeros((1,D.shape[1]))); s.leg=sum(np.linalg.norm(j['off']) for j in J if j['name'] in('LeftLeg','LeftFoot')); s.n=len(s.P['Hips'])
        s.yaw=yawof(s.R['Hips'])
    def flat(s,frames):    # 立っている間の足の向き（基準）
        s.F={k:Ro.from_matrix(ry(-s.yaw[frames])@s.R[k][frames]).mean().as_matrix() for k in('LeftFoot','RightFoot')}
        s.floor=min(np.median(s.P[k][frames,1]) for k in('LeftFoot','RightFoot'))
def retarget(c,i0,i1,rig,heading=None,torso=1):
    """world 回転と、腰の位置（両足首の中点が原点, m）"""
    legT=np.linalg.norm(rig['LeftLeg']-rig['LeftUpLeg'])+np.linalg.norm(rig['LeftFoot']-rig['LeftLeg']); k=legT/c.leg; f=slice(i0,i1)
    y=heading if heading is not None else smooth(c.yaw,12)[f]; Y=ry(-y)
    if len(Y)==1: Y=np.repeat(Y,i1-i0,0)
    W={}
    for b in ORDER:
        R=Y@c.R[MAP[b]][f]
        if b.endswith('Foot'): W[b]=R@c.F[b].T
        else:
            for t in NEXT:
                if b in('Left'+t,'Right'+t): sd=b[:-len(t)]; R=R@arc(rig[sd+NEXT[t]]-rig[b],c.P0[sd+NEXT[t]][0]-c.P0[b][0]); break
            W[b]=R
    pos={a:np.einsum('nij,nj->ni',Y,c.P[a][f])*k for a in('Hips','LeftFoot','RightFoot','LeftUpLeg','RightUpLeg')}
    for a in pos: pos[a][:,1]-=c.floor*k
    return W,pos,k
def forward(rig,W,hips):
    P={'Hips':hips}
    for b in ORDER[1:]: P[b]=P[PAR[b]]+np.einsum('nij,j->ni',W[PAR[b]],rig[b]-rig[PAR[b]])
    return P
def legik(rig,W,hips,ank):
    for s in('Left','Right'):
        P=forward(rig,W,hips); h=P[s+'UpLeg']; u=np.linalg.norm(rig[s+'Leg']-rig[s+'UpLeg']); l=np.linalg.norm(rig[s+'Foot']-rig[s+'Leg'])
        for i in range(len(hips)):
            d=ank[s][i]-h[i]; L=min(np.linalg.norm(d),(u+l)*.9985); d/=np.linalg.norm(d); p=P[s+'Leg'][i]-h[i]+W['Hips'][i][:,2]*.02; p-=d*(p@d); p/=np.linalg.norm(p)
            a=(u*u+L*L-l*l)/(2*L); kn=h[i]+d*a+p*np.sqrt(max(0,u*u-a*a)); W[s+'UpLeg'][i]=arc(P[s+'Leg'][i]-h[i],kn-h[i])@W[s+'UpLeg'][i]
            an=kn+W[s+'Leg'][i]@(rig[s+'Foot']-rig[s+'Leg']); W[s+'Leg'][i]=arc(an-kn,h[i]+d*L-kn)@W[s+'Leg'][i]
def level(W,to=-.02,k=1):   # 顔の平均の上下の向きを水平にそろえる（首と頭で分け合う）
    a=np.arcsin(np.clip(-W['Head'][:,1,2],-1,1)).mean()-to
    for b,w in(('Neck',.5),('Head',1)): W[b]=W[b]@ax('X',np.full(len(W[b]),np.degrees(-a*w*k)))
def tolocal(W): return {b:(W[b] if PAR[b] is None else np.transpose(W[PAR[b]],(0,2,1))@W[b]) for b in ORDER}
def quat(M):
    q=Ro.from_matrix(M).as_quat()
    for i in range(1,len(q)):
        if q[i]@q[i-1]<0: q[i]*=-1
    return q
def loop(q,ex):   # 先頭の手前 ex コマと末尾を混ぜて、つなぎ目を消す。q は [n+ex]
    n=len(q)-ex; o=q[ex:].copy()
    for i in range(ex):
        w=(i+1)/(ex+1); w=w*w*(3-2*w); a=o[n-ex+i]; b=q[i]
        if q.shape[1]==4: b=b if a@b>0 else -b; v=a*(1-w)+b*w; o[n-ex+i]=v/np.linalg.norm(v)
        else: o[n-ex+i]=a*(1-w)+b*w
    return o
def sole(rig,s): return np.array([[0,.012-rig[s+'Foot'][1],-.055],[0,.012-rig[s+'Foot'][1],.10],[0,.02-rig[s+'Foot'][1],.185]])
def grounded(rig,W,ank,lift=None):
    for s in('Left','Right'):
        low=(np.einsum('nij,kj->nki',W[s+'Foot'],sole(rig,s))[:,:,1]+ank[s][:,1:2]).min(1); ank[s][:,1]+=np.maximum(0,.012-low)
    return ank
def walk(name,rig,run=False):   # run: 両足が浮く間がある
    c=Clip(name,60); c.flat(slice(0,c.n)); mid=[]
    # 足が平らな瞬間（足首がいちばん低く遅い）を基準の足の向きにする
    for k in('LeftFoot','RightFoot'):
        v=np.linalg.norm(np.gradient(c.P[k],axis=0),axis=1); fr=np.argsort(v)[:10]; yl=smooth(c.yaw,20)[fr]; c.F[k]=Ro.from_matrix(ry(-yl)@c.R[k][fr]).mean().as_matrix(); mid.append(np.median(c.P[k][fr,1]))
    c.floor=np.mean(mid)-0
    trav=c.P['Hips'][-1]-c.P['Hips'][0]; head=np.arctan2(trav[0],trav[2]); d=np.einsum('ij,nj->ni',ry(-head)[0],c.P['LeftFoot']-c.P['Hips'])[:,2]
    from scipy.signal import find_peaks; pk=find_peaks(smooth(d,2),distance=28 if run else 40)[0]; pk=[p for p in pk if p>14]
    best=None
    for a in pk:
        for b in pk:
            if (36 if run else 45)<b-a<85 and (best is None or abs(a+b-c.n)<abs(sum(best)-c.n)): best=(a,b)
    a,b=best; ex=12; W,pos,k=retarget(c,a-ex,b,rig,np.array([head])); n=b-a
    ankh=rig['LeftFoot'][1]; ank={s:pos[s+'Foot']+[0,ankh,0] for s in('Left','Right')}; hips=pos['Hips']+[0,0,0]
    hips[:,1]+=ankh; v=(hips[-1,2]-hips[ex-1,2])/n*60; t=np.arange(len(hips))/60
    cx=np.mean(hips[:,0])+ (t-t.mean())*((hips[-1,0]-hips[ex-1,0])/n*60)
    for p in [hips,*ank.values()]: p[:,0]-=cx
    z0=hips[ex,2]+v*(t-t[ex]); 
    for p in [hips,*ank.values()]: p[:,2]-=z0
    level(W,.03)
    # 接地している足が一定の速さで後ろへ流れるように、前後の位置をそろえる
    err=np.zeros(len(t)); 
    pts=[]
    for sd in('Left','Right'):
        for q in sole(rig,sd)[:2]: pts.append(np.einsum('nij,j->ni',W[sd+'Foot'],q)+ank[sd])
    vz=np.stack([np.gradient(q[:,2])*60+v for q in pts]); wt=np.exp(-np.minimum(abs(vz)*9,60)); vs=smooth((wt*vz).sum(0)/(wt.sum(0)+(.15 if run else 0)),1.5); print('  slip m/s: mean %.3f max %.3f'%(vs.mean(),abs(vs).max()),'raw v %.2f'%v)
    slip=np.cumsum(vs-vs[ex:].mean())/60; v2=v-vs[ex:].mean(); 
    for p in [hips,*ank.values()]: p[:,2]-=slip
    off=np.mean(hips[:,2]); 
    for p in [hips,*ank.values()]: p[:,2]-=off-rig['Hips'][2]
    grounded(rig,W,ank)
    # 脚が伸びきらない高さへ腰を合わせる
    legT=np.linalg.norm(rig['LeftLeg']-rig['LeftUpLeg'])+np.linalg.norm(rig['LeftFoot']-rig['LeftLeg'])
    P=forward(rig,W,hips); need=np.zeros(len(t))
    for s in('Left','Right'):
        d=P[s+'UpLeg']-ank[s]; hz=np.hypot(d[:,0],d[:,2]); need=np.maximum(need,d[:,1]-np.sqrt((legT*.996)**2-hz**2))
    hips[:,1]-=smooth(np.maximum(need,0),2.5)+.002; legik(rig,W,hips,ank)
    L=tolocal(W); T={x:loop(quat(L[x]),ex) for x in ORDER}; H=loop(hips-rig['Hips'],ex)
    print(name,'cycle %.2fs speed %.2f m/s hip y %.3f..%.3f'%(n/60,v2,H[:,1].min(),H[:,1].max()))
    return T,H,60,v2
def sample(T,H,fps,ph,out=30):   # 位相をずらし、周期を保って間引く
    n=len(H); m=max(8,round(n/fps*out)); x=(np.arange(m)/m*n+ph*n)%n; i=x.astype(int); f=(x-i)[:,None]; j=(i+1)%n
    def lp(q):
        b=q[j].copy()
        if q.shape[1]==4: b[(q[i]*b).sum(1)<0]*=-1
        o=q[i]*(1-f)+b*f; return o/np.linalg.norm(o,axis=1,keepdims=True) if q.shape[1]==4 else o
    return {k:lp(v) for k,v in T.items()},lp(H),m/(n/fps)
def still(name,stand,span,rig,ex=0,head=None):
    """立つ・座るなど、その場の動き。腰の位置は両足首の中点から"""
    c=Clip(name,30); c.flat(slice(*stand)); y=np.array([np.mean(c.yaw[slice(*(head or stand))])]); W,pos,k=retarget(c,*span,rig,y)
    mid=(pos['LeftFoot']+pos['RightFoot'])/2; m0=mid.mean(0); H=pos['Hips']-[m0[0],0,m0[2]]
    return W,H,pos,k
if __name__=='__main__':
    from motions import build; build(globals())
