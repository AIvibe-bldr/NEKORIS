import numpy as np
def load(path):
    t=open(path).read().split(); i=0; J=[]; st=[]; par=-1
    while t[i]!='MOTION':
        w=t[i]
        if w in('ROOT','JOINT'): J.append(dict(name=t[i+1],par=st[-1] if st else -1,ch=[],off=None)); cur=len(J)-1; i+=2
        elif w=='End': J.append(dict(name=J[st[-1]]['name']+'_end',par=st[-1],ch=[],off=None)); cur=len(J)-1; i+=2
        elif w=='{': st.append(cur); i+=1
        elif w=='}': st.pop(); i+=1
        elif w=='OFFSET': J[st[-1]]['off']=np.array([float(x) for x in t[i+1:i+4]]); i+=4
        elif w=='CHANNELS': n=int(t[i+1]); J[st[-1]]['ch']=t[i+2:i+2+n]; i+=2+n
        else: i+=1
    n=int(t[i+2]); dt=float(t[i+5]); D=np.array(t[i+6:],float).reshape(n,-1); return J,dt,D
def ax(a,d):
    r=np.radians(d); c,s=np.cos(r),np.sin(r); M=np.zeros((len(d),3,3)); k='XYZ'.index(a); M[:,k,k]=1; p,q=(k+1)%3,(k+2)%3
    M[:,p,p]=c; M[:,q,q]=c; M[:,p,q]=-s; M[:,q,p]=s; return M
def fk(J,D):
    n=len(D); R={}; P={}; c=0
    for k,j in enumerate(J):
        L=np.tile(np.eye(3),(n,1,1)); T=np.tile(j['off'],(n,1)).astype(float)
        for h in j['ch']:
            if h.endswith('position'): T[:,'XYZ'.index(h[0])]=D[:,c] if j['par']<0 else T[:,'XYZ'.index(h[0])]+D[:,c]
            else: L=L@ax(h[0],D[:,c])
            c+=1
        if j['par']<0: R[k]=L; P[k]=T
        else: p=j['par']; R[k]=R[p]@L; P[k]=P[p]+np.einsum('nij,nj->ni',R[p],T)
    N={j['name']:k for k,j in enumerate(J)}
    return {a:R[k] for a,k in N.items()},{a:P[k] for a,k in N.items()}
