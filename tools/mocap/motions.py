import numpy as np, json
def build(g):
    G=type('G',(),g); ORDER=G.ORDER; rd=G.rd; Ro=G.Ro; res=[]; TORSO=['Hips','Spine','Spine1','Spine2','Neck','Head']
    def slerp(A,B,w):
        d=Ro.from_matrix(np.transpose(A,(0,2,1))@B).as_rotvec(); return A@Ro.from_rotvec(d*np.asarray(w)[:,None]).as_matrix()
    s01=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
    def tame(W,k,rel):     # 上体の前傾を k 倍に。rel: 始めと終わりを結ぶ進み具合
        for b in TORSO:
            A=np.repeat(W[b][:1],len(rel),0); Z=np.repeat(W[b][-1:],len(rel),0); base=slerp(A,Z,rel); old=W[b].copy(); W[b]=slerp(base,W[b],np.full(len(rel),k*(.7 if b=='Neck' else .35 if b=='Head' else 1))); D=W[b]@np.transpose(old,(0,2,1))
            if b=='Spine2':
                for s in('Left','Right'):
                    W[s+'Shoulder']=D@W[s+'Shoulder']
    def calm(W,k):         # 首と頭の振れを k 倍に
        for b in('Neck','Head'):
            M=Ro.from_matrix(W[b]).mean().as_matrix(); W[b]=slerp(np.repeat(M[None],len(W[b]),0),W[b],np.full(len(W[b]),k))
            f=M[:,2]; W[b]=G.ry(-np.arctan2(f[0],f[2]))@W[b]
    def swing(T,k):        # 腕の振りを、平均の姿勢を中心に k 倍に
        for b in('LeftArm','RightArm','LeftForeArm','RightForeArm'):
            q=T[b]; M=Ro.from_quat(q); m=M.mean(); T[b]=(m*Ro.from_rotvec((m.inv()*M).as_rotvec()*k)).as_quat()
            for n in range(1,len(q)):
                if T[b][n]@T[b][n-1]<0: T[b][n]*=-1
    walks=[('walk','35_01',0),('walk','07_01',1),('run','35_24',0),('run','35_24',1)]
    for kind,name,i in walks:
        rig=rd.rig[i]; T,H,fps,v=G.walk(name,rig,kind=='run')
        if kind=='run': swing(T,1.45 if i==0 else 1.7)
        # 旧クリップと同じ位相（左脚が前へ振り出される時）から始める
        a=rd.j['animations'][i]; ch=[c for c in a['channels'] if rd.j['nodes'][c['target']['node']]['name']==f'mixamorigLeftUpLeg_{i}'][0]; q=rd.acc(a['samplers'][ch['sampler']]['output'])[:-1,0]; f=lambda x:np.angle(np.fft.fft(x)[1])
        ph=(f(T['LeftUpLeg'][:,0])-f(q))/(2*np.pi); ph=-ph%1
        T,H,fp=G.sample(T,H,fps,ph,30); res.append((kind+str(i),T,H,fp,dict(loop=1,speed=round(v,3))))
    for i in(0,1):
        rig=rd.rig[i]; stand=rig['Hips']-(rig['LeftFoot']+rig['RightFoot'])/2; an=rig['LeftFoot'][1]
        thigh=np.linalg.norm(rig['LeftLeg']-rig['LeftUpLeg']); seat=np.array([0,stand[1]-thigh*(1-np.cos(1.46)),stand[2]-thigh*np.sin(1.46)])
        def finish(tag,W,H,fps,down,extra):
            # 高さと奥行きを、ゲームの座面に合わせる
            a,b=(H[0],H[-1]) if down else (H[-1],H[0]); rel=(H[:,1]-a[1])/(b[1]-a[1])
            Y=stand[1]+rel*(seat[1]-stand[1]); Z=stand[2]+(H[:,2]-a[2])*( (seat[2]-stand[2])/(b[2]-a[2])); hips=np.stack([(H[:,0]-a[0])*.6,Y,Z],1)
            pr=s01(rel) if down else s01(1-rel); tame(W,.3,pr)
            for sd in('Left','Right'):
                for b in(sd+'Arm',sd+'ForeArm'): W[b]=slerp(slerp(np.repeat(W[b][:1],len(H),0),np.repeat(W[b][-1:],len(H),0),pr),W[b],np.full(len(H),.55))
            ank={s:np.tile(rig[s+'Foot']-[0,an,(rig['LeftFoot'][2]+rig['RightFoot'][2])/2],(len(H),1)) for s in('Left','Right')}
            for s in('Left','Right'): W[s+'Foot'][:]=np.eye(3)
            G.legik(rig,W,hips,ank); L=G.tolocal(W); res.append((tag+str(i),{b:G.quat(L[b]) for b in ORDER},hips-stand,fps,extra))
        W,H,p,k=G.still('14_31',(40,56),(40,96),rig); finish('sit',W,H,30,True,{})
        W,H,p,k=G.still('14_31',(204,224),(200,238),rig); finish('rise',W,H,30,False,{})
        # 座ったままの待機
        ex=14; W,H,p,k=G.still('14_31',(110,190),(104-ex,196),rig); H=H-H.mean(0); calm(W,.45); G.level(W,.1)
        L=G.tolocal(W); res.append(('seated%d'%i,{b:G.loop(G.quat(L[b]),ex)[::2] for b in ORDER},G.loop(H,ex)[::2],15,dict(loop=1)))
        t,(a,b)=[('40_10',(98,168)),('40_11',(76,162))][i]
        W,H,p,k=G.still(t,(a,b),(a-ex,b),rig); H=H-H.mean(0)
        calm(W,.45); G.level(W,.03)
        for s in('Left','Right'): W[s+'Foot'][:]=np.eye(3)
        L=G.tolocal(W); res.append(('idle%d'%i,{b:G.loop(G.quat(L[b]),ex)[::2] for b in ORDER},G.loop(H,ex)[::2],15,dict(loop=1)))
    head=[];buf=[];o=0
    for tag,T,H,fps,ex in res:
        n=len(H); A=np.concatenate([np.concatenate([T[b] for b in ORDER],1)*32767,H*20000],1).round().astype('<i2'); head.append(dict(name=tag,frames=n,fps=round(fps,3),at=o,**ex)); buf.append(A.tobytes()); o+=A.size; print(tag,n,'fr',round(n/fps,2),'s')
    h=json.dumps(dict(bones=ORDER,clips=head)).encode(); h+=b' '*(-len(h)%4)
    open(G.OUT,'wb').write(len(h).to_bytes(4,'little')+h+b''.join(buf)); print('bytes',4+len(h)+o*2)
